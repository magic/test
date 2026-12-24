/**
 * Source line index + script source loading for V8→Istanbul conversion.
 * Extracted from src/lib/coverage/convert.ts.
 */

import type { RawSourceMap } from '../types.js'

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { decodeSourceMap, type DecodedMap } from '../sourcemap.js'

/** one line of a source file with absolute offsets */
export interface CovLine {
  line: number
  start: number
  end: number
  count: number
  ignore: boolean
}

/** a source file with its line index */
export class CovSource {
  lines: CovLine[] = []
  eof: number

  constructor(raw: string) {
    raw = raw.trimEnd()
    this.eof = raw.length
    this.buildLines(raw)
  }

  private buildLines(source: string) {
    let position = 0
    let ignoreCount = 0
    let ignoreAll = false
    const parts = source.split(/(?<=\r?\n)/u)
    for (let i = 0; i < parts.length; i++) {
      const lineStr = parts[i] || ''
      const line: CovLine = {
        line: i + 1,
        start: position,
        end: position + lineStr.length,
        count: 1,
        ignore: false,
      }
      // end excludes the trailing newline characters
      const m = lineStr.match(/\r?\n$/u)
      if (m && m[0]) line.end -= m[0].length

      if (ignoreCount > 0) {
        line.ignore = true
        ignoreCount--
      } else if (ignoreAll) {
        line.ignore = true
      }
      this.lines.push(line)
      position += lineStr.length

      const token = this.parseIgnore(lineStr)
      if (!token) continue
      line.ignore = true
      if (token.count !== undefined) ignoreCount = token.count
      if (token.start !== undefined || token.stop !== undefined) {
        ignoreAll = token.start === true
        ignoreCount = 0
      }
    }
  }

  /**
   * Parses the block-comment ignore tokens (the c8 / v8 / node:coverage
   * "ignore next [n]" and "ignore start" / "ignore stop" forms, see the
   * regexes below).
   */
  private parseIgnore(
    lineStr: string,
  ): { count?: number; start?: boolean; stop?: boolean } | undefined {
    const nextCount = lineStr.match(/^\W*\/\* (?:[cv]8|node:coverage) ignore next (?<count>[0-9]+)/)
    if (nextCount && nextCount.groups) return { count: Number(nextCount.groups.count) }
    if (lineStr.match(/^\W*\/\* (?:[cv]8|node:coverage) ignore next/)) return { count: 1 }
    if (lineStr.match(/\/\* ([cv]8|node:coverage) ignore next/)) return { count: 0 }

    const startStop = lineStr.match(/\/\* [cv]8 ignore (?<mode>start|stop)/)
    if (startStop && startStop.groups) {
      if (startStop.groups.mode === 'start') return { start: true }
      if (startStop.groups.mode === 'stop') return { stop: true }
    }
    const nodeStartStop = lineStr.match(/\/\* node:coverage (?<mode>enable|disable)/)
    if (nodeStartStop && nodeStartStop.groups) {
      if (nodeStartStop.groups.mode === 'disable') return { start: true }
      if (nodeStartStop.groups.mode === 'enable') return { stop: true }
    }
    return undefined
  }

  /**
   * Returns the lines that overlap the [startCol, endCol] offset range.
   * Columns are absolute offsets within the file.
   */
  sliceRange(startCol: number, endCol: number): CovLine[] {
    const lines = this.lines
    let lo = 0
    let hi = lines.length
    while (lo < hi) {
      let mid = (lo + hi) >> 1
      const l = lines[mid]!
      if (startCol >= l.end) {
        lo = mid + 1
      } else if (endCol < l.start) {
        hi = mid - 1
      } else {
        hi = mid
        while (mid >= 0 && startCol < lines[mid]!.end && endCol >= lines[mid]!.start) {
          mid--
        }
        lo = mid + 1
        break
      }
    }
    let end = hi
    while (end < lines.length && startCol < lines[end]!.end && endCol >= lines[end]!.start) {
      end++
    }
    return lines.slice(lo, end)
  }

  /** absolute offset for a 1-based line and relative column */
  relativeToOffset(line: number, relCol: number): number {
    line = Math.max(line, 1)
    const l = this.lines[line - 1]
    if (!l) return this.eof
    return Math.min(l.start + relCol, l.end)
  }
}

/**
 * Context for one generated script: the original source(s) it maps to plus
 * the decoded source map (null when the script has no source map).
 */
export interface SourceEntry {
  /** the resolved absolute original path */
  path: string
  covSource: CovSource
}

export interface ScriptSources {
  /**
   * original sources, keyed by the raw source entry from the map (or by the
   * generated path when there is no map). v8-to-istanbul resolves the path
   * only for reporting; the lookup key stays the raw entry.
   */
  originals: Map<string, SourceEntry>
  /** the generated (transpiled) source, used to translate offsets to lines */
  transpiled: CovSource
  /** decoded source map, or null when the script has no source map */
  map: DecodedMap | null
  /**
   * true when the report for this script shows GENERATED-code line numbers:
   * the executed content provably differs from the file on disk (V8's line
   * structure vs the disk file's) and no source map bridges them. The text
   * report marks those files with a `?` suffix (.plans/COMPONENTS.md, P5).
   */
  generatedOnly: boolean
}

/**
 * Fallback used whenever the script has no readable original source: treat the
 * generated source as the original. Kept as a single helper so the three
 * fallback branches in loadScriptSources stay in lockstep.
 */
export const fallbackScriptSources = (
  generatedPath: string,
  transpiled: CovSource,
  generatedOnly: boolean,
): ScriptSources => ({
  originals: new Map([[generatedPath, { path: generatedPath, covSource: transpiled }]]),
  transpiled,
  map: null,
  generatedOnly,
})

/** number of lines in a source string (trailing newline counted as a line end) */
export const countLines = (source: string): number => source.split('\n').length

export const resolveSourcePath = (
  raw: RawSourceMap | null,
  sourcePath: string,
  generatedPath: string,
): string => {
  if (!sourcePath) return generatedPath
  if (sourcePath.startsWith('file://')) {
    try {
      return fileURLToPath(sourcePath)
    } catch {
      return sourcePath
    }
  }
  sourcePath = sourcePath.replace(/^webpack:\/\//, '')
  const sourceRoot = raw?.sourceRoot ? raw.sourceRoot.replace('file://', '') : ''
  const candidate = path.join(sourceRoot, sourcePath)
  return path.isAbsolute(candidate)
    ? candidate
    : path.resolve(path.dirname(generatedPath), candidate)
}

export const loadScriptSources = async (
  generatedPath: string,
  rawMap: RawSourceMap | null,
  readSource: (p: string) => Promise<string | null>,
  transpiledRaw: string | null,
): Promise<ScriptSources | null> => {
  const raw = transpiledRaw !== null ? transpiledRaw : await readSource(generatedPath)
  if (raw === null) return null
  const transpiled = new CovSource(raw)

  /*
   * When V8 gave us the executed line structure (source-map-cache
   * lineLengths) and it disagrees with the file on disk, the file's line
   * numbers do NOT describe the executed code — a report built without a map
   * would print generated-code coordinates as if they were source lines (the
   * ".svelte files report lines beyond their length" symptom of
   * .plans/COMPONENTS.md, P5). Flag those instead of pretending.
   */
  const differsFromDisk = async (): Promise<boolean> => {
    if (transpiledRaw === null) return false
    const disk = await readSource(generatedPath)
    if (disk === null) return false
    return countLines(disk) !== countLines(transpiledRaw)
  }

  if (!rawMap) {
    return fallbackScriptSources(generatedPath, transpiled, await differsFromDisk())
  }

  const map = decodeSourceMap(rawMap)
  if (!map) {
    // undecodable map: fall back to treating the generated source as original
    return fallbackScriptSources(generatedPath, transpiled, await differsFromDisk())
  }

  const originals = new Map<string, SourceEntry>()
  const sources = rawMap.sources
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i] || ''
    const origPath = resolveSourcePath(rawMap, src, generatedPath)
    const fromContent = rawMap.sourcesContent?.[i]
    const origRaw =
      fromContent !== undefined && fromContent !== null ? fromContent : await readSource(origPath)
    if (origRaw === null) {
      // original source not readable: skip this source entirely
      continue
    }
    originals.set(src === '' ? generatedPath : src, {
      path: origPath,
      covSource: new CovSource(origRaw),
    })
  }
  if (originals.size === 0) {
    // no readable original: report on the generated source instead
    return fallbackScriptSources(generatedPath, transpiled, await differsFromDisk())
  }
  return { originals, transpiled, map, generatedOnly: false }
}

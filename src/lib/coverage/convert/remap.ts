/**
 * V8 range → original-source offset remapping through the source map.
 * Extracted from src/lib/coverage/convert.ts.
 */

import type { ScriptSources } from './source.js'

import { originalPositionTryBoth, originalEndPositionFor } from '../sourcemap.js'

/**
 * Converts one V8 range (in generated offsets) to original-source offsets.
 * Returns null when the range cannot be mapped. `path` is the key into
 * `script.originals` (the raw source entry, or the generated path).
 */
export const remapRange = (
  script: ScriptSources,
  range: { startOffset: number; endOffset: number },
): { path: string; start: number; end: number } | null => {
  if (!script.map) {
    const key = script.originals.keys().next().value
    if (key === undefined) return null
    const only = script.originals.get(key)
    if (!only) return null
    const start = Math.max(0, range.startOffset)
    const end = Math.min(only.covSource.eof, range.endOffset)
    return { path: key, start, end }
  }

  // v8-to-istanbul slices the generated lines with an inclusive start
  // (startCol--), so a range beginning exactly at a line boundary maps from
  // the previous line. The lookup column below still uses the original offset.
  const genLines = script.transpiled.sliceRange(
    Math.max(0, range.startOffset) - 1,
    Math.min(script.transpiled.eof, range.endOffset),
  )
  if (genLines.length === 0) return null

  const firstGen = genLines[0]!
  const lastGen = genLines[genLines.length - 1]!

  const startMap = originalPositionTryBoth(
    script.map,
    firstGen.line,
    Math.max(0, range.startOffset - firstGen.start),
  )
  if (startMap.source === null || startMap.line === null) return null

  const endMap = originalEndPositionFor(script.map, lastGen.line, range.endOffset - lastGen.start)
  if (endMap.source === null || endMap.line === null) return null
  if (startMap.source !== endMap.source) return null

  const entry = script.originals.get(startMap.source)
  if (!entry) return null

  return {
    path: startMap.source,
    start: entry.covSource.relativeToOffset(startMap.line, startMap.column),
    end: entry.covSource.relativeToOffset(endMap.line, endMap.column),
  }
}

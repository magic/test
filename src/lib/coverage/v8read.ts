/**
 * Reads the coverage-*.json files Node.js writes to NODE_V8_COVERAGE and
 * merges them into one set of script coverages.
 *
 * Decomposition (2026-12): this file keeps the loader (loadCoverage); the
 * merge machinery lives in submodules:
 *   - v8read/tree.ts  — RangeTree + range-merge event machinery
 *   - v8read/merge.ts — normalization + function/script merging
 */

import type { SourceMapCache, V8ScriptCoverage } from './types.js'

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import fs from '@magic/fs'
import is from '@magic/types'

import { mergeScriptCovs } from './v8read/merge.js'

export interface LoadResult {
  /** merged scripts, urls converted to absolute paths, sorted by url */
  scripts: V8ScriptCoverage[]
  /** source maps, keyed by the absolute script path */
  sourceMapCache: SourceMapCache
  /** absolute paths of every script that was covered by some process */
  coveredPaths: Set<string>
}

/**
 * Loads all V8 coverage files in a directory and merges them the same way
 * c8 does (mergeProcessCovs over every file).
 *
 * - file:// urls are converted to absolute paths (c8's _normalizeProcessCov)
 * - scripts with non-absolute urls are dropped (c8's omitRelative)
 * - the source-map cache is re-keyed by absolute script path
 * - unreadable or malformed files are skipped
 */
export const loadCoverage = async (tempDir: string): Promise<LoadResult> => {
  const sourceMapCache: SourceMapCache = {}
  const coveredPaths = new Set<string>()
  const byUrl = new Map<string, V8ScriptCoverage[]>()

  let entries: string[]
  try {
    entries = await fs.promises.readdir(tempDir)
  } catch {
    return { scripts: [], sourceMapCache, coveredPaths }
  }

  for (const file of entries) {
    if (!file.endsWith('.json')) continue
    let json: unknown
    try {
      json = JSON.parse(await fs.promises.readFile(path.join(tempDir, file), 'utf8'))
    } catch {
      continue
    }
    if (!is.object(json)) continue
    const proc = json as { result?: V8ScriptCoverage[]; 'source-map-cache'?: SourceMapCache }
    if (!is.array(proc.result)) continue

    const cache = proc['source-map-cache']
    if (is.object(cache)) {
      for (const [k, v] of Object.entries(cache)) {
        if (!is.object(v) || !v.data) continue
        let key = k
        if (key.startsWith('file://')) {
          try {
            key = fileURLToPath(key)
          } catch {
            continue
          }
        }
        sourceMapCache[key] = v
      }
    }

    for (const script of proc.result) {
      if (!script || !is.string(script.url)) continue
      if (!script.url.startsWith('file://')) continue
      let url: string
      try {
        url = fileURLToPath(script.url)
      } catch {
        continue
      }
      if (!path.isAbsolute(url)) continue
      coveredPaths.add(url)
      const list = byUrl.get(url)
      if (list) {
        list.push({ ...script, url })
      } else {
        byUrl.set(url, [{ ...script, url }])
      }
    }
  }

  const scripts: V8ScriptCoverage[] = []
  for (const covs of byUrl.values()) {
    const merged = mergeScriptCovs(covs)
    if (merged) scripts.push(merged)
  }
  // c8 sorts the merged result alphabetically by url
  scripts.sort((a, b) => (a.url === b.url ? 0 : a.url < b.url ? -1 : 1))
  return { scripts, sourceMapCache, coveredPaths }
}

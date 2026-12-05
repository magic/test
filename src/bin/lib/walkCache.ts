/* ---------------------------------------------------------------------------
 * Disk cache for the test-dir walk structure (readRecursive).
 *
 * Every run re-walks test/: readdir + realpath + stat per entry. The walk
 * only needs the STRUCTURE (names, file/dir types, realpaths for symlink
 * cycle detection) — content is re-read by import() anyway — so it can be
 * cached and validated per directory by its mtime (adding/removing/renaming
 * an entry updates the dir mtime on POSIX and NTFS; in-place file edits
 * leave the entry list valid).
 *
 * Lives in node_modules/.magic-test-cache/discovery.json and is cleared with
 * the rest of the cache by clearCache() (it rm's the whole CACHE_DIR).
 * Writes are fire-and-forget with atomic rename; a torn write can never
 * poison the cache (it simply fails validation and forces a re-walk).
 * ------------------------------------------------------------------------- */

import path from 'node:path'

import fs from '@magic/fs'
import is from '@magic/types'

import { CACHE_DIR } from '../../constants.js'
import { writeAtomic } from '../../lib/caches/persistentCache.js'

export type WalkEntry = {
  name: string
  /** 'file' | 'dir' | 'other' (as seen by fs.stat) */
  type: 'file' | 'dir' | 'other'
  realPath: string
}

export type WalkDir = {
  /** mtimeMs of the directory when the entry list was recorded */
  mtime: number
  entries: WalkEntry[]
}

export type WalkCache = {
  /** key: dir relative to test/ ('' for the test/ root) */
  dirs: Record<string, WalkDir>
}

const FILE = path.join(CACHE_DIR, 'discovery.json')

let cache: WalkCache | null = null
let loadPromise: Promise<WalkCache> | null = null

/**
 * Load the walk cache once per process. A missing or corrupt file yields an
 * empty cache (the walk records a fresh one); the process never fails.
 */
export const loadWalkCache = (): Promise<WalkCache> => {
  loadPromise ??= (async () => {
    try {
      const data: unknown = JSON.parse(await fs.readFile(FILE, 'utf-8'))
      if (is.objectNative(data) && is.objectNative((data as { dirs?: unknown }).dirs)) {
        cache = { dirs: (data as { dirs: Record<string, WalkDir> }).dirs }
      }
    } catch {
      // missing/corrupt: fall through to empty cache
    }
    return (cache ??= { dirs: {} })
  })()
  return loadPromise
}

/**
 * Cached entry list for a directory, or undefined when absent or stale
 * (caller re-walks). Validation is one stat per directory: the recorded
 * dir mtime must still match.
 */
export const getWalkDir = async (
  w: WalkCache,
  targetDir: string,
  relDir: string,
): Promise<WalkDir | undefined> => {
  const dir = w.dirs[relDir]
  if (!dir) {
    return undefined
  }
  try {
    const st = await fs.stat(targetDir)
    if (st.mtimeMs === dir.mtime) {
      return dir
    }
  } catch {
    // dir gone
  }
  return undefined
}

/** Record a freshly walked dir (in-memory only; saveWalkCache persists). */
export const recordWalkDir = (
  w: WalkCache,
  relDir: string,
  mtime: number,
  entries: WalkEntry[],
): void => {
  w.dirs[relDir] = { mtime, entries }
}

/** Fire-and-forget atomic save; failures never affect the run. */
export const saveWalkCache = (w: WalkCache): void => {
  void writeAtomic(FILE, JSON.stringify(w)).catch(() => undefined)
}

/** Test hook: drop the in-process state (fresh load next call). */
export const resetWalkCacheForTests = (): void => {
  cache = null
  loadPromise = null
}

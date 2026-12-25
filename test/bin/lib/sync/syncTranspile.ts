import type { Test } from '#src/types.js'

import { cachedTranspileSync } from '#src/bin/lib/sync/syncTranspile.js'

/** Unique-per-run source so every test starts on a cache MISS (fresh key). */
const unique = (tag: string): string =>
  `export const ${tag}${Date.now()}${Math.random().toString(36).slice(2)}: number = 1\n`

/**
 * FIXED source (no timestamp): the on-disk layer persists between runs, so
 * from the second run onwards this exercises the disk-hit path (memory is
 * per-process and starts empty).
 */
const FIXED_SOURCE = 'export const syncDiskHitProbe: number = 7\n'

export default [
  {
    fn: () => cachedTranspileSync(unique('stripA')),
    expect: (js: string) => typeof js === 'string' && !js.includes(': number'),
    info: 'cachedTranspileSync strips type annotations',
  },
  {
    fn: () => {
      const code = unique('stripB')
      const first = cachedTranspileSync(code)
      const second = cachedTranspileSync(code)
      return first === second && !first.includes(': number')
    },
    expect: true,
    info: 'a repeat call returns the cached output (memory hit)',
  },
  {
    fn: () => {
      const code = unique('keepC')
      const js = cachedTranspileSync(code)
      return js.includes('export const') && js.includes('= 1')
    },
    expect: true,
    info: 'the runtime code survives the transpile',
  },
  {
    fn: () => {
      const prev = process.env.MAGIC_TEST_COMPILE_CACHE
      process.env.MAGIC_TEST_COMPILE_CACHE = '0'
      try {
        const js = cachedTranspileSync(unique('nocacheD'))
        return typeof js === 'string' && !js.includes(': number')
      } finally {
        if (prev === undefined) {
          delete process.env.MAGIC_TEST_COMPILE_CACHE
        } else {
          process.env.MAGIC_TEST_COMPILE_CACHE = prev
        }
      }
    },
    expect: true,
    info: 'MAGIC_TEST_COMPILE_CACHE=0 still transpiles (only the cache is off)',
  },
  {
    fn: () => {
      // two distinct sources compile independently (distinct cache keys)
      const a = cachedTranspileSync(unique('multiE1'))
      const b = cachedTranspileSync(unique('multiF2'))
      return a !== b
    },
    expect: true,
    info: 'distinct sources get distinct outputs',
  },
  {
    fn: () => cachedTranspileSync(FIXED_SOURCE),
    expect: (js: string) =>
      js.includes('export const syncDiskHitProbe') && !js.includes(': number'),
    info: 'the fixed-key source transpiles (disk hit from the second run on)',
  },
] satisfies Test[]

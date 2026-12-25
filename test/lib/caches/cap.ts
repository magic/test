import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import {
  DEFAULT_CACHE_MAX_MB,
  enforceCacheCap,
  getCacheMaxBytes,
  walkCache,
} from '#lib/caches/cap.js'
import { cacheReport, formatCacheReport } from '#lib/caches/report.js'

/*
 * One root, one subdirectory per test: the tests in a file share a module
 * registry, and a shared directory would let one test's fixtures show up in
 * another's walk.
 *
 * Under node_modules, NOT under os.tmpdir(): eviction goes through
 * @magic/fs rmrf, which refuses any path outside the cwd (E_OUTSIDE_CWD) —
 * in /tmp every deletion would throw and the cap would silently do nothing.
 */
let root: string
let seq = 0

const sandbox = (): string => {
  const dir = path.join(root, `t${seq++}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

/** A file of `bytes` inside `dir`, aged by `ageMs` (mtime is what evicts). */
const mk = (dir: string, rel: string, bytes: number, ageMs: number): string => {
  const file = path.join(dir, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, 'x'.repeat(bytes))
  const at = new Date(Date.now() - ageMs)
  fs.utimesSync(file, at, at)
  return file
}

const exists = (file: string): boolean => fs.existsSync(file)

export default {
  beforeAll: () => {
    root = fs.mkdtempSync(path.join(process.cwd(), 'node_modules', '.magic-test-cap-'))
  },
  afterAll: () => {
    fs.rmSync(root, { recursive: true, force: true })
  },
  tests: [
    {
      fn: () => {
        const saved = process.env.MAGIC_TEST_CACHE_MAX_MB
        const read = (value?: string) => {
          if (value === undefined) {
            delete process.env.MAGIC_TEST_CACHE_MAX_MB
          } else {
            process.env.MAGIC_TEST_CACHE_MAX_MB = value
          }
          return getCacheMaxBytes()
        }

        try {
          return {
            defaultBytes: read(),
            explicit: read('32'),
            zeroDisables: read('0'),
            negativeDisables: read('-1'),
            garbage: read('not-a-number'),
            defaultMb: DEFAULT_CACHE_MAX_MB,
          }
        } finally {
          if (saved === undefined) {
            delete process.env.MAGIC_TEST_CACHE_MAX_MB
          } else {
            process.env.MAGIC_TEST_CACHE_MAX_MB = saved
          }
        }
      },
      expect: (v: {
        defaultBytes: number
        explicit: number
        zeroDisables: number
        negativeDisables: number
        garbage: number
        defaultMb: number
      }) =>
        v.defaultBytes === v.defaultMb * 1024 * 1024 &&
        v.explicit === 32 * 1024 * 1024 &&
        v.zeroDisables === 0 &&
        v.negativeDisables === 0 &&
        v.garbage === v.defaultMb * 1024 * 1024,
      info: 'the cache cap reads MAGIC_TEST_CACHE_MAX_MB (0 disables, garbage falls back)',
    },
    {
      fn: async () => {
        const dir = sandbox()

        mk(dir, 'src/A.svelte.js', 100, 1000)
        mk(dir, 'src/A.svelte.js.map', 50, 1000)
        mk(dir, 'manifest.json', 9999, 1000)
        mk(dir, 'manifest.lock', 10, 1000)
        mk(dir, 'in-flight.tmp', 7777, 1000)

        const walk = await walkCache(dir)

        return {
          files: walk.files.map(f => path.basename(f.path)).sort(),
          bytes: walk.bytes,
          missing: walk.missing,
        }
      },
      expect: (v: { files: string[]; bytes: number; missing: boolean }) =>
        v.files.join(',') === 'A.svelte.js,A.svelte.js.map' &&
        v.bytes === 150 &&
        v.missing === false,
      info: 'the walk counts derived files and never the manifest, its lock or an in-flight write',
    },
    {
      fn: async () => {
        const walk = await walkCache(path.join(sandbox(), 'does-not-exist'))
        return { missing: walk.missing, bytes: walk.bytes, files: walk.files.length }
      },
      expect: (v: { missing: boolean; bytes: number; files: number }) =>
        v.missing && v.bytes === 0 && v.files === 0,
      info: 'a missing cache dir is reported as missing, not as an error',
    },
    {
      fn: async () => {
        const dir = sandbox()
        fs.writeFileSync(path.join(dir, 'only.js'), 'x'.repeat(100))

        const result = await enforceCacheCap({ dir, capBytes: 1024 })

        return {
          evicted: result.evicted,
          freedBytes: result.freedBytes,
          stillThere: fs.existsSync(path.join(dir, 'only.js')),
          seen: result.seenBytes,
        }
      },
      expect: (v: { evicted: number; freedBytes: number; stillThere: boolean; seen: number }) =>
        v.evicted === 0 && v.freedBytes === 0 && v.stillThere && v.seen === 100,
      info: 'a cache under the cap is left alone',
    },
    {
      fn: async () => {
        const dir = sandbox()
        // three old files and one fresh one, 100 bytes each
        const old1 = mk(dir, 'old1.js', 100, 5000)
        const old2 = mk(dir, 'old2.js', 100, 4000)
        const old3 = mk(dir, 'old3.js', 100, 3000)
        const fresh = mk(dir, 'fresh.js', 100, 0)

        // cap 250 bytes, target 125: evict until at or under half the cap
        const result = await enforceCacheCap({ dir, capBytes: 250, notBefore: Date.now() })

        return {
          evicted: result.evicted,
          freedBytes: result.freedBytes,
          // true when all three old files are GONE
          removed: [old1, old2, old3].every(f => !exists(f)),
          freshSurvived: exists(fresh),
          seen: result.seenBytes,
          bytesAfter: result.bytes,
        }
      },
      expect: (v: {
        evicted: number
        freedBytes: number
        removed: boolean
        freshSurvived: boolean
        seen: number
        bytesAfter: number
      }) =>
        v.seen === 400 &&
        v.evicted === 3 &&
        v.freedBytes === 300 &&
        v.removed &&
        // the file this run produced is never a candidate
        v.freshSurvived &&
        v.bytesAfter === 100,
      info: 'over the cap the oldest files go first and the run’s own output survives',
    },
    {
      fn: async () => {
        const dir = sandbox()
        // both files are NEWER than the cutoff below
        const older = mk(dir, 'older.js', 100, 1000)
        const newer = mk(dir, 'newer.js', 100, 500)

        // 4x over the cap, yet nothing may go: both files postdate notBefore
        const result = await enforceCacheCap({
          dir,
          capBytes: 50,
          notBefore: Date.now() - 2000,
        })

        return {
          evicted: result.evicted,
          olderSurvived: exists(older),
          newerSurvived: exists(newer),
        }
      },
      expect: (v: { evicted: number; olderSurvived: boolean; newerSurvived: boolean }) =>
        v.evicted === 0 && v.olderSurvived && v.newerSurvived,
      info: 'files newer than notBefore are never evicted, however far over the cap',
    },
    {
      fn: async () => {
        const report = await cacheReport()
        const lines = formatCacheReport(report)

        return {
          isObject: typeof report === 'object' && report !== null,
          hasDir: typeof report.dir === 'string' && report.dir.length > 0,
          header: lines[0]?.startsWith('Cache: ') ?? false,
          lines: lines.length,
          stamps: lines.some(l => l.includes('stamps')),
          cap: lines.some(l => l.includes('cap')),
        }
      },
      expect: (v: {
        isObject: boolean
        hasDir: boolean
        header: boolean
        lines: number
        stamps: boolean
        cap: boolean
      }) => v.isObject && v.hasDir && v.header && v.lines >= 3 && v.stamps && v.cap,
      info: 'the cache report describes the real cache dir and always shows stamps and cap',
    },
  ] satisfies Test[],
}

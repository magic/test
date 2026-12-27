import type { FileCoverage } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import { findStaleBuildFiles } from '#lib/coverage/index.js'

// A file coverage entry with one function mapped to a single line.
const fn = (name: string, line: number, hits: number) => ({
  name,
  decl: { start: { line, column: 0 }, end: { line, column: 10 } },
  loc: { start: { line, column: 0 }, end: { line, column: 10 } },
})

const fileCoverage = (functions: Array<[string, number, number]>): FileCoverage => {
  const statementMap: Record<
    string,
    { start: { line: number; column: number }; end: { line: number; column: number } }
  > = {}
  const s: Record<string, number> = {}
  const fnMap: Record<string, ReturnType<typeof fn>> = {}
  const f: Record<string, number> = {}

  functions.forEach(([name, line, hits], i) => {
    const key = String(i)
    fnMap[key] = fn(name, line, hits)
    f[key] = hits
    statementMap[key] = { start: { line, column: 0 }, end: { line, column: 10 } }
    s[key] = hits
  })

  return {
    path: '/fake/file.ts',
    s,
    statementMap,
    f,
    fnMap,
    b: {},
    branchMap: {},
  } as unknown as FileCoverage
}

export default [
  // ---- clean: one compilation -------------------------------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['alpha', 1, 5],
            ['beta', 10, 0],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => Array.isArray(v) && v.length === 0,
    info: 'a single consistent compilation is never flagged',
  },
  {
    fn: () => {
      // a genuinely uncovered function is NOT a duplicate — it must not flag
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['alpha', 1, 0],
            ['beta', 10, 0],
            ['gamma', 20, 3],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'several uncovered functions with distinct lines are not a stale build',
  },
  // ---- stale: same function name at two lines ----------------------------
  {
    fn: () => {
      // exactly the shape a stale dist produces: the merge could not match the
      // remapped positions, so one function landed twice, one with a 0 count
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['enableTracing', 44, 0],
            ['enableTracing', 42, 18],
            ['traceStart', 73, 26980],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 1 && v[0] === '/a.ts',
    info: 'the same function mapped to two different lines is flagged',
  },
  {
    fn: () => {
      // two DIFFERENT functions may legitimately share a start line, so sharing
      // a line is not by itself a problem
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['alpha', 5, 1],
            ['beta', 5, 1],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'distinct functions sharing a start line are not flagged',
  },
  // ---- both hit: a reused name, not map drift -----------------------------
  {
    fn: () => {
      // two entries that are BOTH covered are just a name used twice (a method
      // repeated across objects); with no phantom zero there is nothing to fix
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['run', 10, 3],
            ['run', 12, 7],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'a reused name with no phantom zero is not reported',
  },
  // ---- far apart: two genuinely different functions -----------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['label', 110, 16],
            ['label', 354, 314],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'same-named functions far apart are two real functions, not drift',
  },
  // ---- many entries with one name: a method reused across objects ----------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['destroy', 142, 0],
            ['destroy', 202, 1],
            ['destroy', 217, 1],
            ['destroy', 230, 1],
            ['destroy', 245, 0],
            ['destroy', 379, 2],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'a name repeated many times is a reused method, not map drift',
  },
  // ---- V8 synthetic names never match --------------------------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['<instance_members_initializer>', 7, 0],
            ['<instance_members_initializer>', 16, 6],
            ['<instance_members_initializer>', 28, 2],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: "V8's synthetic member-initialiser name is ignored",
  },
  // ---- V8 call-site inferred names never match ------------------------------
  {
    fn: () => {
      // the exact pair that produced a false "stale dist" warning on a fresh
      // build: V8 inferred one name for two different WebSocket listeners
      const map = new Map<string, FileCoverage>([
        [
          '/cdp.ts',
          fileCoverage([
            ['ws.addEventListener.once', 279, 1],
            ['ws.addEventListener.once', 287, 0],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'an inferred listener name (open/error) is not a stale build',
  },
  {
    fn: () => {
      // V8 joins inferred call-site names with dots; a real identifier can
      // never contain one, so these are inference artefacts, not twins
      const map = new Map<string, FileCoverage>([
        [
          '/worker.ts',
          fileCoverage([
            ['createWorkerPromise.then.traceWorkerOp.kind', 274, 5],
            ['createWorkerPromise.then.traceWorkerOp.kind', 331, 20],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'a dotted V8-inferred name is never a stale-build twin',
  },
  // ---- outside the drift window -------------------------------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/a.ts',
          fileCoverage([
            ['run', 10, 0],
            ['run', 40, 7],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'a near-twin further than the drift window apart is not reported',
  },
  // ---- mixed map ----------------------------------------------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        ['/clean.ts', fileCoverage([['ok', 1, 1]])],
        [
          '/stale.ts',
          fileCoverage([
            ['dup', 4, 0],
            ['dup', 6, 2],
          ]),
        ],
        [
          '/alsoClean.ts',
          fileCoverage([
            ['x', 1, 1],
            ['y', 2, 0],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 1 && v[0] === '/stale.ts',
    info: 'only the file with a duplicated function name is reported',
  },
  // ---- results are sorted for stable output -------------------------------
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([
        [
          '/z.ts',
          fileCoverage([
            ['d', 1, 0],
            ['d', 2, 1],
          ]),
        ],
        [
          '/a.ts',
          fileCoverage([
            ['c', 1, 0],
            ['c', 2, 1],
          ]),
        ],
        [
          '/m.ts',
          fileCoverage([
            ['b', 1, 0],
            ['b', 2, 1],
          ]),
        ],
      ])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => JSON.stringify(v) === JSON.stringify(['/a.ts', '/m.ts', '/z.ts']),
    info: 'the stale file list is sorted',
  },
  // ---- degenerate inputs ---------------------------------------------------
  {
    fn: () => findStaleBuildFiles(new Map<string, FileCoverage>()),
    expect: (v: string[]) => v.length === 0,
    info: 'an empty map reports nothing',
  },
  {
    fn: () => {
      const map = new Map<string, FileCoverage>([['/empty.ts', fileCoverage([])]])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'a file with no functions reports nothing',
  },
  {
    fn: () => {
      // anonymous functions have no name to collide on and are ignored
      const fc = fileCoverage([['a', 1, 1]])
      fc.fnMap = { '0': { name: '', decl: { start: { line: 1, column: 0 } } } } as never
      const map = new Map<string, FileCoverage>([['/anon.ts', fc]])
      return findStaleBuildFiles(map)
    },
    expect: (v: string[]) => v.length === 0,
    info: 'unnamed functions are skipped',
  },
  // ---- real-world smoke: the detector runs on a live coverage map ---------
  {
    fn: async () => {
      // a missing temp dir yields an empty map; the detector must cope with the
      // real shape buildCoverageMap returns, not just hand-made fixtures
      const { buildCoverageMap } = await import('#lib/coverage/index.js')
      const map = await buildCoverageMap({
        cwd: process.cwd(),
        tempDir: path.join(os.tmpdir(), 'magic-no-such-cov-dir'),
        include: ['src'],
        exclude: ['test', '**/*.d.ts'],
        extensions: ['.ts'],
        all: false,
        excludeAfterRemap: true,
      })
      return { size: map.size, stale: findStaleBuildFiles(map) }
    },
    expect: (v: { size: number; stale: string[] }) => v.size === 0 && v.stale.length === 0,
    info: 'the detector handles the live (empty) map from buildCoverageMap',
  },
] satisfies Test[]

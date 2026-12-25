import type { V8Range, V8ScriptCoverage } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { loadCoverage } from '#lib/coverage/v8read.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const URL_A = 'file:///tmp/proj/src/a.ts'

type FnSpec = {
  functionName: string
  ranges: V8Range[]
  isBlockCoverage: boolean
}

const range = (startOffset: number, endOffset: number, count: number): V8Range => ({
  startOffset,
  endOffset,
  count,
})

const fn = (ranges: V8Range[], isBlockCoverage = true, functionName = 'f'): FnSpec => ({
  functionName,
  ranges,
  isBlockCoverage,
})

const script = (functions: FnSpec[], url: string = URL_A, scriptId = '1'): V8ScriptCoverage => ({
  scriptId,
  url,
  functions,
})

/** the shape loadCoverage resolves to (its LoadResult type is not exported) */
interface LoadedCoverage {
  scripts: V8ScriptCoverage[]
  sourceMapCache: Record<string, unknown>
  coveredPaths: Set<string>
}

/** writes one coverage document per entry and loads the merged result */
const load = async (name: string, docs: Record<string, unknown>): Promise<LoadedCoverage> => {
  const tempDir = path.join('/tmp', `magic-test-v8read-merge-${name}-${Date.now()}`)
  fs.rmSync(tempDir, { recursive: true, force: true })
  fs.mkdirSync(tempDir, { recursive: true })
  for (const [file, doc] of Object.entries(docs)) {
    fs.writeFileSync(
      path.join(tempDir, file),
      typeof doc === 'string' ? doc : JSON.stringify(doc),
      'utf8',
    )
  }
  try {
    return await loadCoverage(tempDir)
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

/** "start-end:count" per range, for compact assertions */
const shape = (res: { scripts: V8ScriptCoverage[] }): string[] =>
  res.scripts.flatMap(s =>
    s.functions.map(
      f =>
        `${s.url}#${f.functionName}:${f.isBlockCoverage ? 'blk' : 'fn'}[` +
        f.ranges.map(r => `${r.startOffset}-${r.endOffset}:${r.count}`).join(' ') +
        ']',
    ),
  )

export default [
  {
    fn: () =>
      load('sum', {
        'coverage-1.json': {
          result: [script([fn([range(0, 100, 1), range(10, 30, 1), range(40, 60, 0)])])],
        },
        'coverage-2.json': {
          result: [script([fn([range(0, 100, 2), range(10, 30, 0), range(40, 60, 5)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-100:3 10-30:1 40-60:5]']),
    info: 'loadCoverage sums counts of matching functions across processes',
  },
  {
    fn: () =>
      load('blockwins', {
        'coverage-1.json': { result: [script([fn([range(0, 50, 1)], false)])] },
        'coverage-2.json': { result: [script([fn([range(0, 50, 9)], true)])] },
        'coverage-3.json': { result: [script([fn([range(0, 50, 3)], true)])] },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-50:12]']),
    info: 'block-level granularity replaces function-level granularity when merging',
  },
  {
    fn: () =>
      load('blockfirst', {
        'coverage-1.json': { result: [script([fn([range(0, 50, 1)], true)])] },
        'coverage-2.json': { result: [script([fn([range(0, 50, 9)], false)])] },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-50:1]']),
    info: 'a function-level report never downgrades an already block-level function',
  },
  {
    fn: () =>
      load('diffranges', {
        'coverage-1.json': { result: [script([fn([range(0, 50, 1)], true, 'a')])] },
        'coverage-2.json': { result: [script([fn([range(60, 90, 3)], true, 'b')])] },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))([
        '/tmp/proj/src/a.ts#a:blk[0-50:1]',
        '/tmp/proj/src/a.ts#b:blk[60-90:3]',
      ]),
    info: 'functions are matched by root range, different roots stay separate',
  },
  {
    fn: () =>
      load('split', {
        'coverage-1.json': {
          result: [script([fn([range(0, 100, 1), range(0, 60, 1), range(60, 100, 0)])])],
        },
        'coverage-2.json': {
          result: [script([fn([range(0, 100, 2), range(0, 80, 5)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))([
        '/tmp/proj/src/a.ts#f:blk[0-100:3 0-80:6 0-60:6 60-80:5 80-100:2]',
      ]),
    info: 'overlapping children from different processes are split at shared boundaries',
  },
  {
    fn: () =>
      load('nested', {
        'coverage-1.json': {
          result: [script([fn([range(0, 100, 1), range(10, 40, 0), range(50, 90, 2)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-100:1 10-40:0 50-90:2]']),
    info: 'nested ranges keep their parent/child counts within one process',
  },
  {
    fn: () =>
      load('nestmerge', {
        'coverage-1.json': { result: [script([fn([range(0, 100, 1), range(10, 90, 0)])])] },
        'coverage-2.json': { result: [script([fn([range(0, 100, 2), range(10, 90, 6)])])] },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-100:3 10-90:6]']),
    info: 'identically nested children merge into one child with summed counts',
  },
  {
    fn: () =>
      load('tailchain', {
        'coverage-1.json': {
          result: [script([fn([range(0, 100, 4), range(0, 50, 4), range(50, 100, 4)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-100:4]']),
    info: 'adjacent siblings with equal deltas collapse into their parent range',
  },
  {
    fn: () =>
      load('siblings', {
        'coverage-1.json': {
          result: [script([fn([range(0, 100, 3), range(0, 40, 3), range(50, 90, 1)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[0-100:3 0-40:3 50-90:1]']),
    info: 'siblings with different deltas are kept as separate ranges',
  },
  {
    fn: () =>
      load('samesart', {
        'coverage-1.json': {
          result: [script([fn([range(20, 60, 1), range(20, 40, 1)])])],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[20-60:1 20-40:1]']),
    info: 'ranges sharing a startOffset are ordered by descending endOffset',
  },
  {
    fn: () =>
      load('unsorted', {
        'coverage-1.json': {
          result: [
            script([fn([range(50, 60, 1)], true, 'second'), fn([range(0, 10, 1)], true, 'first')]),
          ],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))([
        '/tmp/proj/src/a.ts#first:blk[0-10:1]',
        '/tmp/proj/src/a.ts#second:blk[50-60:1]',
      ]),
    info: 'merged functions are sorted by their root range',
  },
  {
    fn: () => load('noranges', { 'coverage-1.json': { result: [script([fn([])])] } }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(shape(res))(['/tmp/proj/src/a.ts#f:blk[]']),
    info: 'a function without ranges survives merging and sorts last',
  },
  {
    fn: () =>
      load('urls', {
        'coverage-1.json': {
          result: [script([fn([range(0, 10, 1)])], 'file:///tmp/proj/src/b.ts')],
        },
        'coverage-2.json': {
          result: [script([fn([range(0, 10, 2)])], 'file:///tmp/proj/src/a.ts')],
        },
        'coverage-3.json': {
          result: [script([fn([range(0, 10, 1)])], 'file:///tmp/proj/src/a.ts')],
        },
      }),
    expect: (res: { scripts: V8ScriptCoverage[] }) =>
      is.deep.equal(res.scripts.map(s => s.url))(['/tmp/proj/src/a.ts', '/tmp/proj/src/b.ts']),
    info: 'scripts are grouped by url and sorted alphabetically',
  },
  {
    fn: () =>
      load('sourcemapcache', {
        'coverage-1.json': {
          result: [],
          'source-map-cache': {
            'file:///tmp/proj/src/a.ts': {
              data: { version: 3, sources: ['a.ts'], mappings: 'AAAA' },
              url: null,
            },
            'file://%%bad%%': { data: { version: 3, sources: [], mappings: '' }, url: null },
            plain: { data: { version: 3, sources: ['p'], mappings: 'AAAA' }, url: 'u' },
            nodata: { url: 'x' },
            notobj: 7,
          },
        },
      }),
    expect: (res: { sourceMapCache: Record<string, unknown> }) =>
      is.deep.equal(Object.keys(res.sourceMapCache).sort())(['/tmp/proj/src/a.ts', 'plain']),
    info: 'the source-map cache is re-keyed by absolute path, invalid entries dropped',
  },
  {
    fn: () =>
      load('malformed', {
        'a.json': '{{{ not json',
        'b.txt': 'ignored, not a .json file',
        'c.json': JSON.stringify({ result: 'not an array' }),
        'd.json': JSON.stringify([1, 2, 3]),
        'e.json': JSON.stringify({
          result: [
            null,
            { scriptId: '1', functions: [] },
            { scriptId: '2', url: 42, functions: [] },
            { scriptId: '3', url: 'file://%%bad%%', functions: [] },
            { scriptId: '4', url: '/absolute/not-a-file-url.ts', functions: [] },
          ],
        }),
      }),
    expect: (res: { scripts: unknown[]; coveredPaths: Set<string> }) =>
      has.properties({
        scripts: is.len.eq(0),
        coveredPaths: (paths: Set<string>) => paths.size === 0,
      })(res),
    info: 'malformed documents, non-file urls and unreadable entries are skipped',
  },
  {
    fn: async (): Promise<LoadedCoverage> =>
      loadCoverage('/tmp/magic-test-v8read-merge-does-not-exist'),
    expect: (res: { scripts: unknown[]; sourceMapCache: Record<string, unknown> }) =>
      has.properties({
        scripts: is.len.eq(0),
        sourceMapCache: is.obj,
      })(res),
    info: 'a missing coverage directory yields an empty result instead of throwing',
  },
] satisfies Test[]

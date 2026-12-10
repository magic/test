import type { FileCoverage, RawSourceMap, V8ScriptCoverage } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import { convertScript, mergeFileCoverage } from '#lib/coverage/convert.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const script = (
  functions: V8ScriptCoverage['functions'],
  url = 'file:///tmp/proj/src/gen.js',
): V8ScriptCoverage => ({ scriptId: '0', url, functions })

const blockFn = (
  ranges: { startOffset: number; endOffset: number; count: number }[],
  functionName = 'gen',
): V8ScriptCoverage['functions'] => [{ functionName, ranges, isBlockCoverage: true }]

const loc = (startLine: number, startColumn: number, endLine: number, endColumn: number) => ({
  start: { line: startLine, column: startColumn },
  end: { line: endLine, column: endColumn },
})

const fileCoverage = (over: Partial<FileCoverage> = {}): FileCoverage => ({
  path: '/tmp/proj/src/merge.js',
  all: false,
  statementMap: {},
  s: {},
  fnMap: {},
  f: {},
  branchMap: {},
  b: {},
  ...over,
})

/** converts a source with no source map: the source itself is the report */
const convert = async (
  source: string,
  ranges: { startOffset: number; endOffset: number; count: number }[],
  functions: V8ScriptCoverage['functions'] = blockFn(ranges),
): Promise<FileCoverage[]> =>
  await convertScript(script(functions), {
    sourceMap: null,
    transpiledSource: source,
    readSource: async () => source,
  })

/** the per-line statement counts of a converted file, indexed by line */
const lineCounts = (fc: FileCoverage): Record<number, number> => {
  const out: Record<number, number> = {}
  for (const [key, count] of Object.entries(fc.s)) {
    const statement = fc.statementMap[key]
    if (statement) out[statement.start.line] = count
  }
  return out
}

export default [
  {
    fn: () =>
      convert(['const a = 1', '/* c8 ignore next */', 'const b = 2', 'const c = 3'].join('\n'), [
        { startOffset: 0, endOffset: 60, count: 0 },
      ]),
    expect: (files: FileCoverage[]) =>
      is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 1, 3: 1, 4: 0 }),
    info: 'c8 ignore next zeroes the following line',
  },
  {
    fn: () =>
      convert(
        ['const a = 1', '/* c8 ignore next 2 */', 'const b = 2', 'const c = 3', 'const d = 4'].join(
          '\n',
        ),
        [{ startOffset: 0, endOffset: 80, count: 0 }],
      ),
    expect: (files: FileCoverage[]) =>
      is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 1, 3: 1, 4: 1, 5: 0 }),
    info: 'c8 ignore next N zeroes the next N lines',
  },
  {
    fn: () =>
      convert(
        [
          'const a = 1',
          '/* v8 ignore next */',
          'const b = 2',
          '/* node:coverage ignore next */',
          'const c = 3',
        ].join('\n'),
        [{ startOffset: 0, endOffset: 80, count: 0 }],
      ),
    expect: (files: FileCoverage[]) =>
      is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 1, 3: 1, 4: 1, 5: 1 }),
    info: 'v8 and node:coverage ignore-next tokens are honoured too',
  },
  {
    fn: () =>
      convert(
        [
          'const a = 1',
          '/* c8 ignore start */',
          'const b = 2',
          'const c = 3',
          '/* c8 ignore stop */',
          'const d = 4',
        ].join('\n'),
        [{ startOffset: 0, endOffset: 100, count: 0 }],
      ),
    expect: (files: FileCoverage[]) =>
      is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 1, 3: 1, 4: 1, 5: 1, 6: 0 }),
    info: 'c8 ignore start/stop ignores everything in between',
  },
  {
    fn: () =>
      convert(
        [
          'const a = 1',
          '/* node:coverage disable */',
          'const b = 2',
          '/* node:coverage enable */',
          'const c = 3',
        ].join('\n'),
        [{ startOffset: 0, endOffset: 90, count: 0 }],
      ),
    expect: (files: FileCoverage[]) =>
      is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 1, 3: 1, 4: 1, 5: 0 }),
    info: 'node:coverage disable/enable ignores everything in between',
  },
  {
    fn: () =>
      // line 1 spans offsets [0, 11), line 2 [12, 23) — trailing newlines excluded
      convert('const a = 1\nconst b = 2\n', [
        { startOffset: 0, endOffset: 11, count: 0 },
        { startOffset: 12, endOffset: 23, count: 7 },
      ]),
    expect: (files: FileCoverage[]) => is.deep.equal(lineCounts(files[0]!))({ 1: 0, 2: 7 }),
    info: 'covered and uncovered ranges set the per-line counts',
  },
  {
    fn: () =>
      convertScript(script(blockFn([{ startOffset: 0, endOffset: 5, count: 0 }], 'nope.js')), {
        sourceMap: null,
        readSource: async () => null,
      }),
    expect: is.len.eq(0),
    info: 'an unreadable generated source yields no file coverage',
  },
  {
    fn: () =>
      convertScript(script(blockFn([{ startOffset: 0, endOffset: 5, count: 0 }]), 'src/rel.js'), {
        sourceMap: null,
        readSource: async () => 'const a = 1',
      }),
    expect: is.len.eq(0),
    info: 'a relative script url is not reportable',
  },
  {
    fn: async () => {
      // undecodable source map (mappings is not a string): falls back to the
      // generated source
      const rawMap = {
        version: 3,
        sources: ['main.ts'],
        mappings: 42,
      } as unknown as RawSourceMap
      const files = await convertScript(
        script(blockFn([{ startOffset: 0, endOffset: 11, count: 4 }])),
        {
          sourceMap: rawMap,
          transpiledSource: 'const a = 1\n',
          readSource: async () => 'const a = 1\n',
        },
      )
      return files[0] ?? null
    },
    expect: (fc: FileCoverage | null) =>
      fc !== null && has.properties({ path: has.string('gen.js'), all: false })(fc),
    info: 'an undecodable source map falls back to the generated source',
  },
  {
    fn: async () => {
      // map whose only source cannot be read: also falls back
      const rawMap: RawSourceMap = {
        version: 3,
        sources: ['../missing/main.ts'],
        mappings: 'AAAA',
      }
      const files = await convertScript(
        script(blockFn([{ startOffset: 0, endOffset: 11, count: 4 }])),
        {
          sourceMap: rawMap,
          transpiledSource: 'const a = 1\n',
          readSource: async p => (p.endsWith('gen.js') ? 'const a = 1\n' : null),
        },
      )
      return files[0] ?? null
    },
    expect: (fc: FileCoverage | null) =>
      fc !== null && has.property('path', has.string('gen.js'))(fc),
    info: 'an unreadable mapped source falls back to the generated source',
  },
  {
    fn: async () => {
      const rawMap: RawSourceMap = {
        version: 3,
        sources: ['file:///tmp/proj/src/main.ts'],
        sourcesContent: ['export const answer = 42\n'],
        mappings: 'AAAA',
      }
      const files = await convertScript(
        script(blockFn([{ startOffset: 0, endOffset: 10, count: 3 }])),
        {
          sourceMap: rawMap,
          transpiledSource: 'export const answer = 42\n',
          readSource: async () => null,
        },
      )
      return files[0] ?? null
    },
    expect: (fc: FileCoverage | null) =>
      fc !== null && has.properties({ path: has.string('main.ts'), all: false })(fc),
    info: 'a file:// source entry resolves to a path and uses sourcesContent',
  },
  {
    fn: async () => {
      // the (empty-report) synthetic function marks the file as `all`
      const size = 'const a = 1\nconst b = 2\n'.length
      const files = await convertScript(
        script([
          {
            functionName: '(empty-report)',
            ranges: [{ startOffset: 0, endOffset: size, count: 0 }],
            isBlockCoverage: true,
          },
        ]),
        {
          sourceMap: null,
          readSource: async () => 'const a = 1\nconst b = 2\n',
        },
      )
      return files[0] ?? null
    },
    expect: (fc: FileCoverage | null) =>
      fc !== null && fc.all === true && is.deep.equal(lineCounts(fc))({ 1: 0, 2: 0 }),
    info: 'the synthetic (empty-report) function produces an all=true zeroed file',
  },
  {
    fn: () => {
      // a wide statement first, then a narrower one inside it: the narrower
      // item inherits the wider container's hits
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          statementMap: { '0': loc(1, 0, 1, 40) },
          s: { '0': 3 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          statementMap: { '0': loc(1, 0, 1, 10) },
          s: { '0': 5 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return Object.entries(merged.statementMap).map(
        ([key, statement]) => `${statement.end.column}:${merged.s[key]}`,
      )
    },
    expect: is.deep.equal(['40:3', '10:8']),
    info: 'a narrower statement inherits the hit count of its wider container',
  },
  {
    fn: () => {
      // the other way round: the narrow item comes first and keeps its own
      // hits, the wide item is not contained by it and stays as reported
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          statementMap: { '0': loc(1, 0, 1, 10) },
          s: { '0': 5 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          statementMap: { '0': loc(1, 0, 1, 40) },
          s: { '0': 3 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return Object.entries(merged.statementMap).map(
        ([key, statement]) => `${statement.end.column}:${merged.s[key]}`,
      )
    },
    expect: is.deep.equal(['10:8', '40:3']),
    info: 'a wider statement does not inherit from the narrower item it contains',
  },
  {
    fn: () => {
      // branches are array hits: both sides are summed element-wise
      const branch = (startColumn: number, endColumn: number) => ({
        type: 'branch' as const,
        line: 1,
        loc: loc(1, startColumn, 1, endColumn),
        locations: [loc(1, startColumn, 1, endColumn)],
      })
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({ branchMap: { '0': branch(0, 10) }, b: { '0': [1, 0] } }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({ branchMap: { '0': branch(0, 10) }, b: { '0': [2, 4] } }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return merged.b['0']
    },
    expect: is.deep.equal([3, 4]),
    info: 'branch hits are summed element-wise',
  },
  {
    fn: () => {
      // functions are matched by location and summed
      const fnMapEntry = {
        name: 'f',
        decl: loc(1, 0, 2, 1),
        loc: loc(1, 0, 2, 1),
        line: 1,
      }
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(map, fileCoverage({ fnMap: { '0': fnMapEntry }, f: { '0': 1 } }))
      mergeFileCoverage(map, fileCoverage({ fnMap: { '0': fnMapEntry }, f: { '0': 6 } }))
      return map.get('/tmp/proj/src/merge.js')!.f['0']
    },
    expect: 7,
    info: 'function hits are summed by location',
  },
  {
    fn: () => {
      // an all=true placeholder is replaced wholesale by real coverage
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          all: true,
          statementMap: { '0': loc(1, 0, 1, 10), '1': loc(2, 0, 2, 10) },
          s: { '0': 0, '1': 0 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          statementMap: { '0': loc(1, 0, 1, 10) },
          s: { '0': 9 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return { all: merged.all, s: merged.s, statements: Object.keys(merged.statementMap).length }
    },
    expect: has.properties({ all: false, s: has.property('0', 9), statements: 1 }),
    info: 'real coverage replaces an all=true placeholder',
  },
  {
    fn: () => {
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(map, fileCoverage({ path: '/tmp/a.js' }))
      mergeFileCoverage(map, fileCoverage({ path: '/tmp/b.js' }))
      return [...map.keys()]
    },
    expect: is.deep.equal(['/tmp/a.js', '/tmp/b.js']),
    info: 'different paths are kept as separate entries',
  },
  // ---- collapseDuplicateFunctions -----------------------------------------
  {
    // the stale-dist artifact: one function listed twice, one entry a phantom 0
    fn: () => {
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: {
            '0': {
              name: 'version',
              line: 106,
              loc: loc(106, 0, 106, 20),
              decl: loc(106, 0, 106, 20),
            },
          },
          f: { '0': 0 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: {
            '0': {
              name: 'version',
              line: 106,
              loc: loc(106, 7, 106, 27),
              decl: loc(106, 7, 106, 27),
            },
          },
          f: { '0': 17 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return {
        entries: Object.keys(merged.f).length,
        hits: Object.values(merged.f),
        names: Object.values(merged.fnMap).map((v: { name: string }) => v.name),
      }
    },
    expect: (v: { entries: number; hits: number[]; names: string[] }) =>
      v.entries === 1 && v.hits[0] === 17 && v.names.length === 1 && v.names[0] === 'version',
    info: 'the same function mapped twice collapses to one entry keeping the real hit count',
  },
  {
    fn: () => {
      // f and fnMap must stay keyed in parallel - no orphan hits entries
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: { '0': { name: 'dup', line: 5, loc: loc(5, 0, 5, 9), decl: loc(5, 0, 5, 9) } },
          f: { '0': 3 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: { '0': { name: 'dup', line: 5, loc: loc(5, 4, 5, 13), decl: loc(5, 4, 5, 13) } },
          f: { '0': 9 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      const orphan = Object.keys(merged.f).filter(k => !merged.fnMap[k])
      return { orphan, hits: Object.values(merged.f) }
    },
    expect: (v: { orphan: string[]; hits: number[] }) =>
      v.orphan.length === 0 && v.hits.length === 1,
    info: 'collapsing leaves no hits entry without a matching function entry',
  },
  {
    fn: () => {
      // the same name on DIFFERENT lines is a reused method, not a duplicate
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: {
            '0': { name: 'destroy', line: 10, loc: loc(10, 0, 10, 9), decl: loc(10, 0, 10, 9) },
          },
          f: { '0': 0 },
        }),
      )
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: {
            '0': { name: 'destroy', line: 80, loc: loc(80, 0, 80, 9), decl: loc(80, 0, 80, 9) },
          },
          f: { '0': 4 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return Object.keys(merged.f).length
    },
    expect: 2,
    info: 'the same function name on different lines is kept twice',
  },
  {
    fn: () => {
      // merging must never invent coverage: an uncovered twin stays uncovered
      const map = new Map<string, FileCoverage>()
      mergeFileCoverage(
        map,
        fileCoverage({
          fnMap: { '0': { name: 'solo', line: 3, loc: loc(3, 0, 3, 9), decl: loc(3, 0, 3, 9) } },
          f: { '0': 0 },
        }),
      )
      const merged = map.get('/tmp/proj/src/merge.js')!
      return Object.values(merged.f)
    },
    expect: (v: number[]) => v.length === 1 && v[0] === 0,
    info: 'a single uncovered function is left at zero',
  },
] satisfies Test[]

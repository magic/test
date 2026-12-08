import type { RawSourceMap } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import {
  GREATEST_LOWER_BOUND,
  LEAST_UPPER_BOUND,
  decodeSourceMap,
  generatedPositionFor,
  originalEndPositionFor,
  originalPositionFor,
  originalPositionTryBoth,
} from '#lib/coverage/sourcemap.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

const encodeVLQ = (value: number): string => {
  let v = value < 0 ? ((-value << 1) | 1) >>> 0 : (value << 1) >>> 0
  let out = ''
  do {
    let digit = v & 31
    v >>>= 5
    if (v > 0) digit |= 32
    out += ALPHABET.charAt(digit)
  } while (v > 0)
  return out
}

/**
 * Encodes mappings from absolute segments: [generatedColumn, sourceIndex,
 * originalLine (0-based), originalColumn, nameIndex?]. Source/state indices
 * carry over between generated lines, exactly like a real source map.
 */
const encodeMappings = (lines: [number, number, number, number, number?][][]): string => {
  let srcIdx = 0
  let origLine = 0
  let origCol = 0
  let nameIdx = 0
  return lines
    .map(segments => {
      let prevGenCol = 0
      return segments
        .map(segment => {
          const [genCol, s, ol, oc, n] = segment
          let out = encodeVLQ(genCol - prevGenCol)
          prevGenCol = genCol
          out += encodeVLQ(s - srcIdx)
          srcIdx = s
          out += encodeVLQ(ol - origLine)
          origLine = ol
          out += encodeVLQ(oc - origCol)
          origCol = oc
          if (n !== undefined) {
            out += encodeVLQ(n - nameIdx)
            nameIdx = n
          }
          return out
        })
        .join(',')
    })
    .join(';')
}

const MAP: RawSourceMap = {
  version: 3,
  sources: ['a.ts', 'b.ts'],
  // gen line 1: col 0 -> a.ts:1:0, col 5 -> a.ts:1:10, col 10 -> b.ts:4:2
  // gen line 2: col 0 -> a.ts:2:0, col 4 -> a.ts:2:4
  // gen line 3: no segments
  // gen line 4: col 2 -> b.ts:5:1
  mappings: encodeMappings([
    [
      [0, 0, 0, 0],
      [5, 0, 0, 10],
      [10, 1, 3, 2],
    ],
    [
      [0, 0, 1, 0],
      [4, 0, 1, 4],
    ],
    [],
    [[2, 1, 4, 1]],
  ]),
}

const decoded = decodeSourceMap(MAP)!

export default [
  {
    fn: () => ({ perLine: decoded.perLine, sources: decoded.sources }),
    expect: has.properties({
      sources: is.deep.equal(['a.ts', 'b.ts']),
      perLine: is.deep.equal([
        [
          [0, 0, 0, 0],
          [5, 0, 0, 10],
          [10, 1, 3, 2],
        ],
        [
          [0, 0, 1, 0],
          [4, 0, 1, 4],
        ],
        [],
        [[2, 1, 4, 1]],
      ]),
    }),
    info: 'decodeSourceMap decodes deltas back into absolute segments',
  },
  {
    fn: () => {
      const res = {
        empty: decodeSourceMap({ version: 3, sources: ['a'], mappings: '' }),
        invalid: decodeSourceMap({ version: 3, sources: [], mappings: 5 as never }),
        noSources: decodeSourceMap({ version: 3, sources: [], mappings: 'AAAA' }),
        sourceRoot: decodeSourceMap({
          version: 3,
          sources: ['a.ts'],
          sourceRoot: 'src/',
          mappings: 'AAAA',
        }),
      }
      return {
        emptyPerLineNull: res.empty?.perLine === null,
        invalidNull: res.invalid === null,
        // 'AAAA' still decodes to one segment even without sources
        noSourcesDecodes: (res.noSources?.perLine ?? []).length === 1,
        noSourcesEmpty: (res.noSources?.sources ?? []).length === 0,
        sourceRootTrailingSlashStripped: res.sourceRoot?.sourceRoot === 'src',
      }
    },
    expect: has.properties({
      emptyPerLineNull: true,
      invalidNull: true,
      noSourcesDecodes: true,
      noSourcesEmpty: true,
      sourceRootTrailingSlashStripped: true,
    }),
    info: 'decodeSourceMap handles empty, invalid and sourceRoot maps',
  },
  {
    fn: () => {
      const reverse = [...decoded.reverse.entries()]
      const keys = reverse.map(([k]) => k)
      return {
        keys: is.deep.equal(keys.sort())(['0:0', '0:1', '1:3', '1:4']),
        // sorted by original column within each (source, line)
        sortedByColumn: reverse.every(([, list]) =>
          list.every((entry, i) => i === 0 || list[i - 1]![0] <= entry[0]),
        ),
        entriesAreGeneratedPositions: reverse.every(([, list]) =>
          list.every(entry => entry.length === 3 && entry.every(is.num)),
        ),
        groupsPerSourceLine: reverse.length === 4,
      }
    },
    expect: has.properties({
      keys: true,
      sortedByColumn: true,
      entriesAreGeneratedPositions: true,
      groupsPerSourceLine: true,
    }),
    info: 'the reverse index groups original positions and sorts them by column',
  },
  {
    fn: () => ({
      // greatest lower bound: the segment at or before the column
      at0: originalPositionFor(decoded, 1, 0, GREATEST_LOWER_BOUND),
      mid: originalPositionFor(decoded, 1, 7, GREATEST_LOWER_BOUND),
      exact: originalPositionFor(decoded, 1, 10, GREATEST_LOWER_BOUND),
      beyond: originalPositionFor(decoded, 1, 100, GREATEST_LOWER_BOUND),
      before: originalPositionFor(decoded, 1, 4, GREATEST_LOWER_BOUND),
      line2: originalPositionFor(decoded, 2, 4, GREATEST_LOWER_BOUND),
    }),
    expect: has.properties({
      at0: has.properties({ source: 'a.ts', line: 1, column: 0 }),
      mid: has.properties({ source: 'a.ts', line: 1, column: 10 }),
      exact: has.properties({ source: 'b.ts', line: 4, column: 2 }),
      beyond: has.properties({ source: 'b.ts', line: 4, column: 2 }),
      before: has.properties({ source: 'a.ts', line: 1, column: 0 }),
      line2: has.properties({ source: 'a.ts', line: 2, column: 4 }),
    }),
    info: 'originalPositionFor with GREATEST_LOWER_BOUND finds the segment before the column',
  },
  {
    fn: () => ({
      // least upper bound: the exact segment, else the first one after it
      after: originalPositionFor(decoded, 1, 7, LEAST_UPPER_BOUND),
      exact: originalPositionFor(decoded, 1, 10, LEAST_UPPER_BOUND),
      between: originalPositionFor(decoded, 1, 3, LEAST_UPPER_BOUND),
      beyond: originalPositionFor(decoded, 1, 100, LEAST_UPPER_BOUND),
    }),
    expect: has.properties({
      after: has.properties({ source: 'b.ts', line: 4, column: 2 }),
      exact: has.properties({ source: 'b.ts', line: 4, column: 2 }),
      between: has.properties({ source: 'a.ts', line: 1, column: 10 }),
      // nothing at or after column 100
      beyond: has.properties({ source: null, line: null, column: 0 }),
    }),
    info: 'originalPositionFor with LEAST_UPPER_BOUND finds the segment at or after the column',
  },
  {
    fn: () => ({
      emptyLine: originalPositionFor(decoded, 3, 0, GREATEST_LOWER_BOUND),
      missingLine: originalPositionFor(decoded, 99, 0, LEAST_UPPER_BOUND),
      emptyMap: originalPositionFor(
        decodeSourceMap({ version: 3, sources: ['a'], mappings: '' })!,
        1,
        0,
        GREATEST_LOWER_BOUND,
      ),
      // a source index beyond `sources` resolves to null
      unknownSource: originalPositionFor(
        decodeSourceMap({
          version: 3,
          sources: ['a.ts'],
          mappings: encodeMappings([[[0, 4, 0, 0]]]),
        })!,
        1,
        0,
        GREATEST_LOWER_BOUND,
      ),
    }),
    expect: has.properties({
      emptyLine: has.properties({ source: null, line: null, column: 0 }),
      missingLine: has.properties({ source: null, line: null }),
      emptyMap: has.properties({ source: null, line: null }),
      unknownSource: has.properties({ source: null, line: 1 }),
    }),
    info: 'unmapped lines, missing lines and unknown sources resolve to null',
  },
  {
    fn: () => ({
      hits: originalPositionTryBoth(decoded, 1, 7),
      unmapped: originalPositionTryBoth(decoded, 3, 0),
      // the column-0 minimum-line tweak: position 0 of a line wins when it
      // maps to a later original line than the queried column
      tweak: originalPositionTryBoth(
        decodeSourceMap({
          version: 3,
          sources: ['a.ts'],
          mappings: encodeMappings([
            [
              [0, 0, 5, 0],
              [4, 0, 2, 0],
            ],
          ]),
        })!,
        1,
        4,
      ),
    }),
    expect: has.properties({
      hits: has.properties({ source: 'a.ts', line: 1, column: 10 }),
      unmapped: has.properties({ line: null }),
      tweak: has.properties({ line: 6 }),
    }),
    info: 'originalPositionTryBoth falls back and prefers the line-start mapping',
  },
  {
    fn: () => ({
      // least upper bound in the reverse index
      lubStart: generatedPositionFor(decoded, 0, 1, 0, LEAST_UPPER_BOUND),
      lubMid: generatedPositionFor(decoded, 0, 1, 5, LEAST_UPPER_BOUND),
      lubBeyond: generatedPositionFor(decoded, 0, 1, 99, LEAST_UPPER_BOUND),
      glbStart: generatedPositionFor(decoded, 0, 1, 0, GREATEST_LOWER_BOUND),
      glbMid: generatedPositionFor(decoded, 0, 1, 5, GREATEST_LOWER_BOUND),
      glbBeyond: generatedPositionFor(decoded, 0, 1, 99, GREATEST_LOWER_BOUND),
      missingKey: generatedPositionFor(decoded, 1, 9, 0, LEAST_UPPER_BOUND),
    }),
    expect: has.properties({
      lubStart: has.properties({ line: 1, column: 0 }),
      lubMid: has.properties({ line: 1, column: 5 }),
      lubBeyond: has.properties({ line: null }),
      glbStart: has.properties({ line: 1, column: 0 }),
      // greatest lower bound: the last entry at or before the column
      glbMid: has.properties({ line: 1, column: 0 }),
      glbBeyond: has.properties({ line: 1, column: 5 }),
      missingKey: has.properties({ line: null, column: 0 }),
    }),
    info: 'generatedPositionFor searches the reverse index in both biases',
  },
  {
    fn: () => ({
      withinRange: originalEndPositionFor(decoded, 1, 8),
      secondLine: originalEndPositionFor(decoded, 2, 5),
      lastLine: originalEndPositionFor(decoded, 4, 3),
      unmapped: originalEndPositionFor(decoded, 3, 5),
      // a generated column with no mapping before it has no end position
      unknownSource: originalEndPositionFor(
        decodeSourceMap({
          version: 3,
          sources: ['a.ts'],
          mappings: encodeMappings([[[0, 3, 0, 0]]]),
        })!,
        1,
        1,
      ),
    }),
    expect: has.properties({
      withinRange: has.properties({ source: 'a.ts', line: 1 }),
      secondLine: has.properties({ source: 'a.ts', line: 2 }),
      lastLine: has.properties({ source: 'b.ts', line: 5 }),
      unmapped: has.properties({ source: null, line: null }),
      unknownSource: has.properties({ source: null, line: null }),
    }),
    info: 'originalEndPositionFor extends a range to the next mapping',
  },
] satisfies Test[]

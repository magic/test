import type { Test } from '#src/types.js'

import is from '@magic/types'

import { decodeSourceMap } from '#src/lib/coverage/sourcemap.js'
import { adjustSourceMap, type CodeEdit } from '#src/lib/svelte/compile/adjustSourceMap.js'
import { compileSvelte } from '#src/lib/svelte/compile/compileSvelte.js'
import { processImportsWithEdits } from '#src/lib/svelte/compile/processImports.js'
import { transformForNodeWithEdits } from '#src/lib/svelte/compile/transformForNode.js'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** minimal VLQ encoder so the test can build maps with known content */
const encodeVLQ = (value: number): string => {
  let vlq = value < 0 ? ((-value << 1) | 1) >>> 0 : (value << 1) >>> 0
  let out = ''
  for (;;) {
    let digit = vlq & 31
    vlq >>>= 5
    if (vlq > 0) {
      digit |= 32
    }
    out += B64[digit] ?? ''
    if (vlq === 0) {
      break
    }
  }
  return out
}

/** one segment: [genCol, srcIdx, origLine0, origCol] on generated line genLine0 */
const buildMap = (lines: Array<Array<[number, number, number, number]>>): string => {
  let srcIdx = 0
  let origLine = 0
  let origCol = 0
  const parts = lines.map(segs => {
    let prevGenCol = 0
    const segStrs = segs.map(([genCol, s, ol, oc]) => {
      let str = encodeVLQ(genCol - prevGenCol)
      prevGenCol = genCol
      str += encodeVLQ(s - srcIdx)
      srcIdx = s
      str += encodeVLQ(ol - origLine)
      origLine = ol
      str += encodeVLQ(oc - origCol)
      origCol = oc
      return str
    })
    return segStrs.join(',')
  })
  return JSON.stringify({
    version: 3,
    sources: ['Fixture.svelte'],
    names: [],
    mappings: parts.join(';'),
  })
}

const tests: Test[] = [
  // ---- synthetic: the shift case ------------------------------------------------
  {
    fn: () => {
      // Single line: the edit replaces 'x' (index 15) with a 17-char path
      // (+16 delta). The segment sits AFTER the edit on the SAME line
      // (`const`, index 19) — its column must shift by the delta.
      const before = "import A from 'x'; const a = 1;\n"
      const after = "import A from 'very/long/path.js'; const a = 1;\n"
      const edit: CodeEdit = { start: 15, end: 16, text: 'very/long/path.js' }
      const map = buildMap([[[19, 0, 9, 0]]])

      const adjusted = adjustSourceMap(map, before, after, [edit])
      const decoded = decodeSourceMap(JSON.parse(adjusted!))

      const at = decoded?.perLine?.[0]?.[0]
      return {
        genCol: at?.[0],
        origLine: at ? at[2] + 1 : null,
        origCol: at?.[3],
      }
    },
    expect: (v: { genCol: number; origLine: number | null; origCol: number }) =>
      v.genCol === 19 + 16 && v.origLine === 10 && v.origCol === 0,
    info: 'generated columns after an edit shift by the delta; source side untouched',
  },
  // ---- synthetic: multi-line edit (newline removed) ------------------------------
  {
    fn: () => {
      // A multi-line import collapses to one line: everything moves up a line.
      const before = "import {\n  a,\n  b\n} from 'x';\nconst c = 2;\n"
      const after = "import { a, b } from 'x';\nconst c = 2;\n"
      const edit: CodeEdit = {
        start: 0,
        end: before.indexOf('\nconst c'),
        text: "import { a, b } from 'x';",
      }
      // `const c` is on generated line 5 (index 4); lines 1-4 carry no segments.
      const map = buildMap([[], [], [], [], [[6, 0, 20, 0]]])

      const adjusted = adjustSourceMap(map, before, after, [edit])
      const decoded = decodeSourceMap(JSON.parse(adjusted!))
      // `const c` was on generated line 5 (index 4), now on line 2 (index 1).
      return {
        movedToLine1: decoded?.perLine?.[1]?.[0]?.[2] === 20,
        oldLineGone: (decoded?.perLine?.[4] ?? []).length === 0,
      }
    },
    expect: (v: { movedToLine1: boolean; oldLineGone: boolean }) =>
      v.movedToLine1 === true && v.oldLineGone === true,
    info: 'edits that remove newlines move segments to the new line',
  },
  // ---- synthetic: segments inside a rewritten range are dropped ------------------
  {
    fn: () => {
      // The edit replaces the whole import line INCLUDING its newline
      // (multi-line -> one-line collapse): everything after moves up a line.
      const before = "import A from 'x';\nconst a = 1;\n"
      const after = "import A from 'y.js';const a = 1;\n"
      // segment strictly INSIDE the edit (dropped) + segment on the next line
      const map = buildMap([[[5, 0, 1, 0]], [[6, 0, 9, 0]]])
      const edit: CodeEdit = { start: 0, end: 19, text: "import A from 'y.js';" }

      const adjusted = adjustSourceMap(map, before, after, [edit])
      const decoded = decodeSourceMap(JSON.parse(adjusted!))
      const line0 = decoded?.perLine?.[0] ?? []
      return {
        // the moved segment (`const`, old line 2 col 6) lands on line 1...
        movedToLine0: line0.some(seg => seg[2] === 9),
        // ...the inside-the-edit segment is gone, and nothing is left on line 2
        oldLineGone: (decoded?.perLine?.[1] ?? []).length === 0,
        line0Count: line0.length,
      }
    },
    expect: (v: { movedToLine0: boolean; oldLineGone: boolean; line0Count: number }) =>
      v.movedToLine0 === true && v.oldLineGone === true && v.line0Count === 1,
    info: 'mappings inside a rewritten range are dropped; newline-removing edits move segments up',
  },
  // ---- synthetic: no edits -> map returned unchanged ------------------------------
  {
    fn: () => {
      const before = 'const a = 1;\n'
      const map = buildMap([[[0, 0, 0, 0]]])
      const same = adjustSourceMap(map, before, before, [])
      const noOpEdit = adjustSourceMap(map, before, before, [{ start: 0, end: 5, text: 'const' }])
      return { same: same === map, noOpEdit: noOpEdit === map }
    },
    expect: (v: { same: boolean; noOpEdit: boolean }) => v.same === true && v.noOpEdit === true,
    info: 'no edits (or a no-op edit) leaves the map byte-identical',
  },
  // ---- synthetic: garbage in, garbage out ------------------------------------------
  {
    fn: () => {
      return {
        undef: adjustSourceMap(undefined, 'a', 'b', []),
        garbage: adjustSourceMap('not json', 'a', 'b', [{ start: 0, end: 1, text: 'x' }]),
        emptyMappings: adjustSourceMap('{"version":3,"sources":[],"mappings":""}', 'a', 'b', [
          { start: 0, end: 1, text: 'x' },
        ]),
      }
    },
    expect: (v: { undef: unknown; garbage: unknown; emptyMappings: unknown }) =>
      v.undef === undefined && v.garbage === 'not json' && is.string(v.emptyMappings),
    info: 'missing/undecodable maps pass through unchanged',
  },
  // ---- integration: the real compile pipeline keeps the map honest -----------------
  {
    fn: async () => {
      // UsesAppImports.svelte rewrites BOTH of its $app/* imports to long
      // file:// shim URLs (+100 chars of shift) — the stale-map symptom of
      // .plans/COMPONENTS.md, P5.
      const SRC = 'src/lib/svelte/testFixtures/components/UsesAppImports.svelte'
      const { js, map } = await compileSvelte(SRC)
      const { code: processed, edits } = await processImportsWithEdits(js, SRC, [])
      const { code: final, edits: transformEdits } = transformForNodeWithEdits(processed, SRC)

      // The import rewrites must actually have happened, or the test proves nothing.
      if (edits.length === 0) {
        return { skipped: true }
      }

      const srcLines = await countLines(SRC)
      const decodedOld = decodeSourceMap(JSON.parse(map!))
      const oldSegments = countSegments(decodedOld)

      const adjusted = adjustSourceMap(
        adjustSourceMap(map, js, processed, edits),
        processed,
        final,
        transformEdits,
      )
      const decoded = decodeSourceMap(JSON.parse(adjusted!))
      const perLine = decoded?.perLine ?? []

      // Every remapped original line must be within the source file.
      let maxOrigLine = 0
      let segments = 0
      for (const segs of perLine) {
        for (const seg of segs ?? []) {
          segments++
          if (seg[2] + 1 > maxOrigLine) {
            maxOrigLine = seg[2] + 1
          }
        }
      }
      // Segments may be lost where a rewrite swallowed them (the import lines
      // carry their own mappings back to the script source), never wholesale.
      return {
        skipped: false,
        srcLines,
        maxOrigLine,
        segments,
        oldSegments,
        editDelta: edits.reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0),
      }
    },
    expect: (v: {
      skipped: boolean
      srcLines?: number
      maxOrigLine?: number
      segments?: number
      oldSegments?: number
      editDelta?: number
    }) =>
      v.skipped === false &&
      (v.editDelta ?? 0) > 50 &&
      (v.maxOrigLine ?? Infinity) <= (v.srcLines ?? 0) &&
      (v.segments ?? 0) > 0 &&
      (v.segments ?? 0) >= Math.floor((v.oldSegments ?? 0) / 2),
    info: 'adjusted map: every remapped line is within the component source (P5 acceptance)',
  },
]

const countSegments = (decoded: ReturnType<typeof decodeSourceMap>): number => {
  let n = 0
  for (const segs of decoded?.perLine ?? []) {
    n += segs?.length ?? 0
  }
  return n
}

const countLines = async (p: string): Promise<number> => {
  const { readSource } = await import('#src/lib/caches/persistentCache.js')
  const { source } = await readSource(p)
  return source.split('\n').length
}

export default tests satisfies Test[]

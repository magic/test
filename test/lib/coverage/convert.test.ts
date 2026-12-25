import type { V8ScriptCoverage, RawSourceMap } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { convertScript, mergeFileCoverage } from '#lib/coverage/convert.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const nonEmptyObject = (v: unknown): boolean => is.objectNative(v) && Object.keys(v).length > 0

export default [
  {
    fn: async () => {
      const script: V8ScriptCoverage = {
        scriptId: '0',
        url: 'file:///tmp/proj/src/test.js',
        functions: [
          {
            functionName: 'testFunction',
            ranges: [{ startOffset: 0, endOffset: 50, count: 1 }],
            isBlockCoverage: false,
          },
        ],
      }

      const result = await convertScript(script, {
        sourceMap: null,
        readSource: async p => {
          if (p.endsWith('test.js')) {
            return 'function testFunction() { return 42; }'
          }

          return ''
        },
      })

      // cleanup any files convertScript may have written
      const testFilePath = '/tmp/proj/src/test.js'
      if (fs.existsSync(testFilePath)) {
        fs.unlinkSync(testFilePath)
      }
      const tempDir = '/tmp/proj/src'
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true })
      }
      return result
    },
    expect: [
      is.arr,
      has.at(0, [
        has.property('path', is.str),
        has.property('s', is.obj),
        has.property('fnMap', nonEmptyObject),
      ]),
    ],
    info: 'convertScript converts V8ScriptCoverage to FileCoverage with proper properties',
  },
  {
    fn: async () => {
      const script: V8ScriptCoverage = {
        scriptId: '0',
        url: 'file:///tmp/proj/src/bundle.js',
        functions: [
          {
            functionName: 'bundleFn',
            ranges: [{ startOffset: 0, endOffset: 30, count: 2 }],
            isBlockCoverage: false,
          },
        ],
      }

      const rawMap: RawSourceMap = {
        version: 3,
        sources: ['../src/main.ts'],
        sourcesContent: ['export function main() { return 42; }'],
        mappings: 'AAAA',
        sourceRoot: 'file:///tmp/proj/src',
      }

      const result = await convertScript(script, {
        sourceMap: rawMap,
        transpiledSource: 'function main() { return 42; }',
        readSource: async p => {
          if (p.includes('main.ts')) return 'export function main() { return 42; }'
          if (p.includes('bundle.js')) return 'function main() { return 42; }'
          return ''
        },
      })
      return result[0] ?? null
    },
    expect: has.properties({
      path: has.string('main.ts'),
      s: nonEmptyObject,
    }),
    info: 'convertScript works with source map',
  },
  {
    fn: async () => {
      const script: V8ScriptCoverage = {
        scriptId: '0',
        url: 'file:///tmp/proj/src/block.js',
        functions: [
          {
            functionName: 'blockFn',
            ranges: [
              { startOffset: 0, endOffset: 10, count: 1 },
              { startOffset: 10, endOffset: 20, count: 0 },
              { startOffset: 20, endOffset: 30, count: 1 },
            ],
            isBlockCoverage: true,
          },
        ],
      }

      const result = await convertScript(script, {
        sourceMap: null,
        readSource: async p => {
          if (p.endsWith('block.js')) return 'if (true) { return 1; } else { return 0; }'
          return ''
        },
      })
      return result[0] ?? null
    },
    expect: has.property('branchMap', nonEmptyObject),
    info: 'convertScript handles block coverage with branches',
  },
  {
    fn: async () => {
      const fc1 = {
        path: '/tmp/test.js',
        all: false,
        statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 20 } } },
        s: { '0': 1 },
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      }
      const fc2 = {
        path: '/tmp/test.js',
        all: false,
        statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 20 } } },
        s: { '0': 2 },
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      }

      const map = new Map()
      mergeFileCoverage(map, fc1)
      mergeFileCoverage(map, fc2)
      return map.get('/tmp/test.js')
    },
    expect: [is.obj, has.property('s', has.property('0', 3))],
    info: 'mergeFileCoverage merges coverage counts correctly',
  },
  {
    fn: async () => {
      const fcReal = {
        path: '/tmp/real.js',
        all: false,
        statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } } },
        s: { '0': 5 },
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      }
      const fcEmpty = {
        path: '/tmp/real.js',
        all: true,
        statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } } },
        s: { '0': 0 },
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      }

      const map = new Map()
      mergeFileCoverage(map, fcReal)
      mergeFileCoverage(map, fcEmpty)
      return map.get('/tmp/real.js')
    },
    expect: has.properties({ all: false, s: has.property('0', 5) }),
    info: 'mergeFileCoverage ignores empty report when real coverage exists',
  },
  {
    // P5 (.plans/COMPONENTS.md): when the executed content provably differs
    // from the file on disk (V8 lineLengths vs disk) and no source map
    // bridges them, the report would print generated-code coordinates as if
    // they were source lines — the entry must be flagged instead.
    fn: async () => {
      const script: V8ScriptCoverage = {
        scriptId: '0',
        url: 'file:///tmp/proj/src/unmapped.js',
        functions: [
          {
            functionName: 'testFunction',
            ranges: [{ startOffset: 0, endOffset: 10, count: 1 }],
            isBlockCoverage: false,
          },
        ],
      }
      const result = await convertScript(script, {
        sourceMap: null,
        // 4 executed lines vs a 1-line file on disk
        transpiledSource: 'aaaa\nbbbb\ncccc\ndddd\n',
        readSource: async () => 'function testFunction() { return 42; }\n',
      })
      return { count: result.length, unmapped: result[0]?.unmapped, path: result[0]?.path }
    },
    expect: (v: { count: number; unmapped: unknown; path: string }) =>
      v.count === 1 && v.unmapped === true && v.path === '/tmp/proj/src/unmapped.js',
    info: 'no-map script whose executed content differs from disk is flagged unmapped',
  },
  {
    fn: async () => {
      const script: V8ScriptCoverage = {
        scriptId: '0',
        url: 'file:///tmp/proj/src/mapped.js',
        functions: [
          {
            functionName: 'testFunction',
            ranges: [{ startOffset: 0, endOffset: 10, count: 1 }],
            isBlockCoverage: false,
          },
        ],
      }
      const disk = 'function testFunction() { return 42; }\n'
      const sameShape = await convertScript(script, {
        sourceMap: null,
        transpiledSource: disk,
        readSource: async () => disk,
      })
      const noTranspiled = await convertScript(script, {
        sourceMap: null,
        transpiledSource: null,
        readSource: async () => disk,
      })
      return {
        sameShape: sameShape[0]?.unmapped,
        noTranspiled: noTranspiled[0]?.unmapped,
      }
    },
    expect: (v: { sameShape: unknown; noTranspiled: unknown }) =>
      v.sameShape === undefined && v.noTranspiled === undefined,
    info: 'plain unmapped scripts (executed content == disk) are NOT flagged',
  },
] satisfies Test[]

import type { V8ScriptCoverage, RawSourceMap } from '#lib/coverage/types.js'
import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import path from 'node:path'

import { convertScript, mergeFileCoverage } from '#lib/coverage/convert.js'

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
        readSource: p => {
          if (p.endsWith('test.js')) {
            return 'function testFunction() { return 42; }'
          }
          return ''
        },
      })

      if (!Array.isArray(result) || result.length === 0) {
        throw new Error('Expected convertScript to return an array')
      }

      if (result.length === 0) {
        throw new Error('Expected at least one FileCoverage in result')
      }

      const firstCoverage = result[0]
      if (!firstCoverage || !firstCoverage.path || typeof firstCoverage.s !== 'object') {
        throw new Error('Expected valid FileCoverage object')
      }

      const fnMap = firstCoverage.fnMap
      if (Object.keys(fnMap).length === 0) {
        throw new Error('Expected at least one function in fnMap')
      }

      const testFilePath = '/tmp/proj/src/test.js'
      if (fs.existsSync(testFilePath)) {
        fs.unlinkSync(testFilePath)
      }
      const tempDir = '/tmp/proj/src'
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true })
      }
      return true
    },
    expect: true,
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
        readSource: p => {
          if (p.includes('main.ts')) return 'export function main() { return 42; }'
          if (p.includes('bundle.js')) return 'function main() { return 42; }'
          return ''
        },
      })

      if (!Array.isArray(result) || result.length === 0) {
        throw new Error('Expected convertScript to return an array with source map')
      }

      const firstCoverage = result[0]
      if (!firstCoverage || !firstCoverage.path || !firstCoverage.path.includes('main.ts')) {
        throw new Error('Expected FileCoverage path to include main.ts')
      }

      const s = firstCoverage.s
      if (typeof s !== 'object' || Object.keys(s).length === 0) {
        throw new Error('Expected statement coverage')
      }

      return true
    },
    expect: true,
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
        readSource: p => {
          if (p.endsWith('block.js')) return 'if (true) { return 1; } else { return 0; }'
          return ''
        },
      })

      if (!Array.isArray(result) || result.length === 0) {
        throw new Error('Expected convertScript to return an array with block coverage')
      }

      const firstCoverage = result[0]
      if (!firstCoverage) {
        throw new Error('Expected FileCoverage object')
      }
      const branchMap = firstCoverage.branchMap
      if (Object.keys(branchMap).length === 0) {
        throw new Error('Expected branch coverage in branchMap')
      }

      return true
    },
    expect: true,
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

      const merged = map.get('/tmp/test.js')
      if (!merged) {
        throw new Error('Expected merged coverage')
      }
      if (merged.s['0'] !== 3) {
        throw new Error(`Expected merged count 3, got ${merged.s['0']}`)
      }

      return true
    },
    expect: true,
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

      const merged = map.get('/tmp/real.js')
      if (!merged) {
        throw new Error('Expected merged coverage')
      }
      if (merged.s['0'] !== 5) {
        throw new Error(`Expected count 5 after empty merge, got ${merged.s['0']}`)
      }
      if (merged.all !== false) {
        throw new Error('Expected all=false after merging real then empty')
      }

      return true
    },
    expect: true,
    info: 'mergeFileCoverage ignores empty report when real coverage exists',
  },
] satisfies TestCase[]

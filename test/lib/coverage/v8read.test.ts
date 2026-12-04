import type { SourceMapCache, V8ScriptCoverage } from '#lib/coverage/types.js'
import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import path from 'node:path'

import { loadCoverage } from '#lib/coverage/v8read.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const writeCoverageFile = (tempDir: string, functions: V8ScriptCoverage['functions']): void => {
  const coverageData = {
    result: [
      {
        scriptId: '0',
        url: 'file:///tmp/proj/src/a.ts',
        functions,
      },
    ],
  }
  fs.mkdirSync(tempDir, { recursive: true })
  fs.writeFileSync(path.join(tempDir, 'coverage-1.json'), JSON.stringify(coverageData), 'utf8')
}

const loadAndClean = async (
  tempDir: string,
): Promise<{ scripts: V8ScriptCoverage[]; sourceMapCache: SourceMapCache }> => {
  const result = await loadCoverage(tempDir)
  fs.rmSync(tempDir, { recursive: true, force: true })
  return result
}

export default [
  {
    fn: async () => {
      const tempDir = path.join('/tmp', `magic-test-coverage-v8read-${Date.now()}`)
      writeCoverageFile(tempDir, [
        {
          functionName: 'add',
          ranges: [
            { startOffset: 0, endOffset: 30, count: 5 },
            { startOffset: 30, endOffset: 60, count: 3 },
          ],
          isBlockCoverage: false,
        },
      ])
      return await loadAndClean(tempDir)
    },
    expect: (res: { scripts: V8ScriptCoverage[] }) => {
      const script = res.scripts.find(s => is.str(s.url) && s.url.includes('a.ts'))
      return (
        !!script && is.len.eq(1)(script.functions) && script.functions[0]?.functionName === 'add'
      )
    },
    info: 'loadCoverage reads coverage-*.json and returns merged script coverages',
  },
  {
    fn: async () => {
      const tempDir = path.join('/tmp', `magic-test-coverage-v8read-${Date.now()}`)
      writeCoverageFile(tempDir, [
        {
          functionName: 'add',
          ranges: [{ startOffset: 0, endOffset: 30, count: 5 }],
          isBlockCoverage: true,
        },
      ])
      return await loadAndClean(tempDir)
    },
    expect: has.property('sourceMapCache', is.obj),
    info: 'loadCoverage returns sourceMapCache',
  },
  {
    fn: async () => {
      const tempDir = path.join('/tmp', `magic-test-coverage-v8read-${Date.now()}`)
      writeCoverageFile(tempDir, [
        {
          functionName: 'add',
          ranges: [
            { startOffset: 0, endOffset: 10, count: 1 },
            { startOffset: 10, endOffset: 20, count: 0 },
            { startOffset: 20, endOffset: 30, count: 1 },
          ],
          isBlockCoverage: true,
        },
      ])
      const result = await loadAndClean(tempDir)
      return result.scripts[0] ?? null
    },
    expect: (script: V8ScriptCoverage | null) =>
      script !== null &&
      is.len.eq(1)(script.functions) &&
      script.functions[0]?.isBlockCoverage === true,
    info: 'loadCoverage handles block coverage',
  },
] satisfies TestCase[]

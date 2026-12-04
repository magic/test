import type { V8ScriptCoverage } from '#lib/coverage/types.js'
import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import path from 'node:path'

import { loadCoverage } from '#lib/coverage/v8read.js'

export default [
  {
    fn: async () => {
      const tempDir = path.join('/tmp', 'magic-test-coverage-v8read-' + Date.now())
      fs.mkdirSync(tempDir, { recursive: true })

      // Write a coverage-*.json file with one script and one function
      const coverageData = {
        result: [
          {
            scriptId: '0',
            url: 'file:///tmp/proj/src/a.ts',
            functions: [
              {
                functionName: 'add',
                ranges: [
                  { startOffset: 0, endOffset: 30, count: 5 },
                  { startOffset: 30, endOffset: 60, count: 3 },
                ],
                isBlockCoverage: false,
              },
            ],
          },
        ],
      }

      fs.writeFileSync(path.join(tempDir, 'coverage-1.json'), JSON.stringify(coverageData), 'utf8')

      const result = await loadCoverage(tempDir)

      // Should have one script
      const script = result.scripts.find(s => s.url.includes('a.ts'))
      if (!script || script.functions.length === 0 || !script.functions[0]) {
        throw new Error('Expected script with a.ts url and function')
      }

      // Function name should match
      if (script.functions[0].functionName !== 'add') {
        throw new Error(`Expected function name add, got ${script.functions[0].functionName}`)
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true })
      return true
    },
    expect: true,
    info: 'loadCoverage reads coverage-*.json and returns merged script coverages',
  },
  {
    fn: async () => {
      const tempDir = path.join('/tmp', 'magic-test-coverage-v8read-' + Date.now())
      fs.mkdirSync(tempDir, { recursive: true })

      // Write coverage with source map cache
      const coverageData = {
        result: [
          {
            scriptId: '0',
            url: 'file:///tmp/proj/src/a.ts',
            functions: [
              {
                functionName: 'add',
                ranges: [{ startOffset: 0, endOffset: 30, count: 5 }],
                isBlockCoverage: true,
              },
            ],
          },
        ],
      }

      fs.writeFileSync(path.join(tempDir, 'coverage-1.json'), JSON.stringify(coverageData), 'utf8')

      const result = await loadCoverage(tempDir)

      // Should have source map cache
      if (!result.sourceMapCache || typeof result.sourceMapCache !== 'object') {
        throw new Error('Expected sourceMapCache object')
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true })
      return true
    },
    expect: true,
    info: 'loadCoverage returns sourceMapCache',
  },
  {
    fn: async () => {
      const tempDir = path.join('/tmp', 'magic-test-coverage-v8read-' + Date.now())
      fs.mkdirSync(tempDir, { recursive: true })

      // Write coverage with block coverage
      const coverageData = {
        result: [
          {
            scriptId: '0',
            url: 'file:///tmp/proj/src/a.ts',
            functions: [
              {
                functionName: 'add',
                ranges: [
                  { startOffset: 0, endOffset: 10, count: 1 },
                  { startOffset: 10, endOffset: 20, count: 0 },
                  { startOffset: 20, endOffset: 30, count: 1 },
                ],
                isBlockCoverage: true,
              },
            ],
          },
        ],
      }

      fs.writeFileSync(path.join(tempDir, 'coverage-1.json'), JSON.stringify(coverageData), 'utf8')

      const result = await loadCoverage(tempDir)

      // Should have script with block coverage
      const script = result.scripts[0]
      if (!script) {
        throw new Error('Expected script')
      }
      if (script.functions.length === 0 || !script.functions[0]) {
        throw new Error('Expected at least one function')
      }
      if (script.functions[0].isBlockCoverage !== true) {
        throw new Error('Expected isBlockCoverage true')
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true })
      return true
    },
    expect: true,
    info: 'loadCoverage handles block coverage',
  },
] satisfies TestCase[]

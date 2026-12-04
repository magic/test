import type { TestCase } from '#src/types.js'

import type { V8ScriptCoverage } from '#lib/coverage/convert.js'

import { convertScript } from '#lib/coverage/convert.js'

import fs from 'node:fs'
import path from 'node:path'

export default [
  {
    fn: async () => {
      // Create a synthetic V8ScriptCoverage object for testing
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

      // Call convertScript with null sourceMap (no source map) and readSource that returns the generated source
      const result = await convertScript(script, {
        sourceMap: null,
        readSource: (p) => {
          // Return a simple string representation of the file - synchronous
          if (p.endsWith('test.js')) {
            return 'function testFunction() { return 42; }'
          }
          return ''
        },
      })

      // Should return a FileCoverage array
      if (!Array.isArray(result) || result.length === 0) {
        throw new Error('Expected convertScript to return an array')
      }

      // Should have at least one FileCoverage
      if (result.length === 0) {
        throw new Error('Expected at least one FileCoverage in result')
      }

      // Should be a valid FileCoverage object
      const firstCoverage = result[0]
      if (!firstCoverage.path || typeof firstCoverage.s !== 'object') {
        throw new Error('Expected valid FileCoverage object')
      }

      // Should have at least one function in fnMap
      const fnMap = firstCoverage.fnMap
      if (Object.keys(fnMap).length === 0) {
        throw new Error('Expected at least one function in fnMap')
      }

      // Should have at least one branch in branchMap
      if (Object.keys(firstCoverage.branchMap).length === 0) {
        throw new Error('Expected at least one branch in branchMap')
      }

      // Cleanup
      const testFilePath = '/tmp/proj/src/test.js'
      if (fs.existsSync(testFilePath)) {
        fs.unlinkSync(testFilePath)
      }
      // Also clean up any intermediate files
      const tempDir = '/tmp/proj/src'
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true })
      }
      return true
    },
    expect: true,
    info: 'convertScript converts V8ScriptCoverage to FileCoverage with proper properties',
  },
] satisfies TestCase[]
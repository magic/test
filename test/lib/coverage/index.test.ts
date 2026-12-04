import type { TestCase } from '#src/types.js'

import { buildCoverageMap } from '#lib/coverage/index.js'

export default [
  {
    fn: async () => {
      // Verify buildCoverageMap is callable and returns a Promise
      const opts = {
        tempDir: '/tmp/nonexistent',
        cwd: '/tmp',
        include: ['src/**'],
        exclude: ['test/**'],
        extensions: ['.js', '.ts'],
      }
      const result = buildCoverageMap(opts)
      if (!result || typeof result.then !== 'function') {
        throw new Error('buildCoverageMap should return a Promise')
      }
      const coverageMap = await result
      if (!(coverageMap instanceof Map)) {
        throw new Error('buildCoverageMap should return a Map')
      }
      return true
    },
    expect: true,
    info: 'buildCoverageMap works correctly',
  },
] satisfies TestCase[]

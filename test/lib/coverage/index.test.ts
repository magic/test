import type { TestCase } from '#src/types.js'

import { buildCoverageMap } from '#lib/coverage/index.js'
import { is } from '#src/index.js'

export default [
  {
    fn: () =>
      buildCoverageMap({
        tempDir: '/tmp/nonexistent',
        cwd: '/tmp',
        include: ['src/**'],
        exclude: ['test/**'],
        extensions: ['.js', '.ts'],
      }),
    expect: (map: unknown) => is.instance(map, Map),
    info: 'buildCoverageMap resolves to a coverage Map',
  },
] satisfies TestCase[]

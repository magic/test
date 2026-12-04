import type { TestCase } from '#src/types.js'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
import { getImportNames, mutatesImportedState } from '#src/lib/analysis/index.js'

export default [
  {
    fn: () =>
      getImportNames(
        'import { a, b } from "mod"; import c from "mod2"; import * as d from "mod3";',
      ),
    expect: [is.arr, is.len.eq(4), has.includes('a', 'b', 'c', 'd')],
    info: 'getImportNames returns all import binding names',
  },
  {
    fn: () => mutatesImportedState('import { a } from "mod"; a.x = 1;', ['a']),
    expect: true,
    info: 'mutatesImportedState detects assignment to an imported binding',
  },
  {
    fn: () => mutatesImportedState('import { a } from "mod"; const x = 1;', ['a']),
    expect: false,
    info: 'mutatesImportedState returns false when the import is not mutated',
  },
] satisfies TestCase[]

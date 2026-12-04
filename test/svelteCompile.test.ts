import type { TestCase } from '#src/types.js'

import { is } from '#src/index.js'
import { compileSvelte } from '#src/lib/svelte/compile/compileSvelte.js'

export default [
  {
    fn: () => compileSvelte,
    expect: is.fn,
    info: 'compileSvelte is a function',
  },
] satisfies TestCase[]

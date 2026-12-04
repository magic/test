import { compileSvelte } from '#src/lib/svelte/compile/compileSvelte.js'

export default [
  {
    fn: async () => {
      // Verify compileSvelte is a function
      if (typeof compileSvelte !== 'function') {
        throw new Error('compileSvelte is not a function')
      }
      return true
    },
    info: 'compileSvelte is a function',
  },
]

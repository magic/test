import { getImportNames, mutatesImportedState } from '#src/lib/analysis/index.js'

export default [
  {
    fn: () => {
      // Test getImportNames with named, default, and namespace imports
      const names = getImportNames(
        'import { a, b } from "mod"; import c from "mod2"; import * as d from "mod3";',
      )
      if (names.length !== 4) throw new Error(`expected 4 names, got ${names.length}`)
      if (
        !names.includes('a') ||
        !names.includes('b') ||
        !names.includes('c') ||
        !names.includes('d')
      )
        throw new Error('missing import names')
      return true
    },
    info: 'getImportNames returns all import binding names',
  },
  {
    fn: () => {
      // mutatesImportedState should detect assignment to imported binding
      const mut = mutatesImportedState('import { a } from "mod"; a.x = 1;', ['a'])
      if (!mut) throw new Error('should detect mutation')
      // no mutation
      const notMut = mutatesImportedState('import { a } from "mod"; const x = 1;', ['a'])
      if (notMut) throw new Error('should not detect mutation')
      return true
    },
    info: 'mutatesImportedState detects mutation of imported bindings',
  },
]

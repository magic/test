import type { TestCase } from '#src/types.js'

import { globToRegExp } from '#lib/coverage/filter.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

export default [
  {
    fn: () => globToRegExp('**/*.js'),
    expect: (re: unknown) =>
      is.instance(re, RegExp) &&
      (re as RegExp).test('foo.js') &&
      (re as RegExp).test('src/lib/foo.js') &&
      !(re as RegExp).test('src/lib/foo.ts'),
    info: 'globToRegExp compiles **/*.js to a RegExp matching .js files at any depth',
  },
  {
    fn: () => {
      const srcTs = globToRegExp('src/**/*.ts')
      const anyTs = globToRegExp('**/*.ts')
      return {
        srcMatchesDeep: srcTs.test('src/lib/thing.ts'),
        srcRejectsRoot: !srcTs.test('lib/thing.ts'),
        anyMatchesTop: anyTs.test('thing.ts'),
      }
    },
    expect: has.properties({
      srcMatchesDeep: true,
      srcRejectsRoot: true,
      anyMatchesTop: true,
    }),
    info: 'globToRegExp honors literal path prefixes',
  },
] satisfies TestCase[]

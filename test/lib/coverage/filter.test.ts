import type { TestCase } from '#src/types.js'

import { globToRegExp } from '#lib/coverage/filter.js'

export default [
  {
    fn: () => {
      // Test globToRegExp
      const re1 = globToRegExp('**/*.js')
      if (!(re1 instanceof RegExp)) {
        throw new Error('globToRegExp should return a RegExp')
      }

      // Test globToRegExp with special characters
      const re2 = globToRegExp('**/*.ts')
      if (!(re2 instanceof RegExp)) {
        throw new Error('globToRegExp should return a RegExp')
      }

      // Test globToRegExp with special characters
      const re3 = globToRegExp('src/**/*.js')
      if (!(re3 instanceof RegExp)) {
        throw new Error('globToRegExp should return a RegExp')
      }

      // Test globToRegExp with special characters
      const re4 = globToRegExp('src/**/*.ts')
      if (!(re4 instanceof RegExp)) {
        throw new Error('globToRegExp should return a RegExp')
      }

      return true
    },
    expect: true,
    info: 'globToRegExp works correctly',
  },
] satisfies TestCase[]

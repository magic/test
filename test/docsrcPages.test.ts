import type { TestCase } from '#src/types.js'

import { is } from '#src/index.js'

export default [
  {
    fn: async () => {
      const pageModules = [
        // getting-started
        await import('../docsrc/pages/getting-started.js'),
        // cli
        await import('../docsrc/pages/cli.js'),
        // common-pitfalls
        await import('../docsrc/pages/cli/common-pitfalls.js'),
        // flags
        await import('../docsrc/pages/cli/flags.js'),
        // performance-tips
        await import('../docsrc/pages/cli/performance-tips.js'),
        // sharding-cheatsheet
        await import('../docsrc/pages/cli/sharding-cheatsheet.js'),
        // error-codes-quicklook
        await import('../docsrc/pages/error-codes-quicklook.js'),
      ]
      return pageModules.map(mod => {
        const view = mod.View
        const elements = is.fn(view) ? view() : null
        return {
          viewIsFn: is.fn(view),
          elementCount: is.arr(elements) ? elements.length : -1,
        }
      })
    },
    expect: (pages: Array<{ viewIsFn: boolean; elementCount: number }>) =>
      is.len.eq(7)(pages) && pages.every(p => p.viewIsFn && is.gt(p.elementCount, 0)),
    info: 'Executes each docsrc page View and ensures a non-empty result array',
  },
] satisfies TestCase[]

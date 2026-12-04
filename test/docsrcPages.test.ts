export default [
  {
    fn: async () => {
      // Exercise each docsrc page's View function and ensure it returns a non‑empty array.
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

      // Verify each page returns an array with at least one element.
      pageModules.forEach((mod, i) => {
        const View = mod.View
        if (typeof View !== 'function') {
          throw new Error(`Page ${i + 1} missing View export`)
        }
        const pageElements = View()
        if (!Array.isArray(pageElements) || pageElements.length === 0) {
          throw new Error(`Page ${i + 1} returned empty or non-array`)
        }
      })
      return true
    },
    info: 'Executes each docsrc page View and ensures a non‑empty result array',
  },
]

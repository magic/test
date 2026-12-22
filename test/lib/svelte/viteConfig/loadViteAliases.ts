import path from 'node:path'

import fs from '@magic/fs'
import is from '@magic/types'

import { configCache, aliasCache } from '#lib/svelte/viteConfig/cache.js'
import { loadViteAliases } from '#lib/svelte/viteConfig/loadViteAliases.js'
import { CACHE_DIR } from '#src/constants.js'

// Each test uses its own fixture root so the suite is safe under parallel
// execution (no shared mutable state between tests).
const makeRoot = (name: string) => path.join(CACHE_DIR, 'viteConfig', 'loadViteAliases', name)

// Each test drops ONLY its own root's cache entries (scoped deletes) instead
// of cache.clear(): sibling suites run concurrently on the main thread and
// share this module graph — a blanket clear wipes THEIR entries too (e.g.
// the parseTsConfig suite's tsconfig cache mid-test).
const dropRootCaches = (root: string) => {
  aliasCache.delete(root + ':vite')
  aliasCache.delete(root + ':tsconfig')
  configCache.delete(root + ':vite-full')
}

export default {
  afterAll: async () => {
    await fs.rmrf(path.join(CACHE_DIR, 'viteConfig', 'loadViteAliases'))
  },
  tests: [
    {
      fn: async () => {
        const root = makeRoot('no-config')
        dropRootCaches(root)
        await fs.mkdirp(root)
        const result = await loadViteAliases(root)
        return result
      },
      expect: [],
      info: 'returns [] when no config file exists',
    },
    {
      fn: async () => {
        const root = makeRoot('valid-config')
        dropRootCaches(root)
        await fs.mkdirp(root)
        await fs.writeFile(
          path.join(root, 'vite.config.js'),
          `
            export default {
              resolve: { alias: { find: '@', replacement: './src' } }
            }
          `,
        )
        const result = await loadViteAliases(root)
        return result
      },
      expect: is.len.eq(1),
      info: 'loads aliases from config',
    },
    {
      fn: async () => {
        const root = makeRoot('broken-config')
        dropRootCaches(root)
        await fs.mkdirp(root)
        await fs.writeFile(path.join(root, 'vite.config.js'), `invalid syntax`)

        await new Promise(r => setTimeout(r, 10))

        const result = await loadViteAliases(root)
        return result
      },
      expect: [],
      info: 'catches parse errors and returns []',
    },
    {
      fn: async () => {
        const root = makeRoot('cached')
        dropRootCaches(root)
        await fs.mkdirp(root)
        const configPath = path.join(root, 'vite.config.js')

        // Establish real state: a valid config exists and has been loaded
        // once (this also records the config's mtime for cache validation).
        await fs.writeFile(
          configPath,
          `
            export default {
              resolve: { alias: { find: '@', replacement: './src' } }
            }
          `,
        )
        const first = await loadViteAliases(root)
        if (!is.array(first) || first.length !== 1) {
          return false
        }

        // Plant a sentinel in the cache — a cache hit must return it without
        // re-parsing the (different) config on disk.
        aliasCache.set(root + ':vite', [{ find: '$sentinel', replacement: '/root/src/lib' }])
        const result = await loadViteAliases(root)
        return result
      },
      expect: [{ find: '$sentinel', replacement: '/root/src/lib' }],
      info: 'returns cached result without parsing config',
    },
  ],
}

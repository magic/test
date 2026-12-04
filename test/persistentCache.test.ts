import {
  getCacheRelPath,
  writeAtomic,
  loadManifest,
  saveManifest,
  getCachedCompile,
  recordCompile,
  clearCache,
  sweepStaleManifest,
  getCacheDir,
} from '#src/lib/caches/persistentCache.js'

export default [
  {
    fn: () => {
      // Verify exports are functions
      const exports = {
        getCacheRelPath,
        writeAtomic,
        loadManifest,
        saveManifest,
        getCachedCompile,
        recordCompile,
        clearCache,
        sweepStaleManifest,
        getCacheDir,
      }
      Object.entries(exports).forEach(([name, fn]) => {
        if (typeof fn !== 'function') {
          throw new Error(`${name} is not a function`)
        }
      })
      return true
    },
    info: 'persistentCache exports are functions',
  },
  {
    fn: () => {
      // Exercise the pure/path-only helpers without touching the shared
      // on-disk cache (mutating it would interfere with other suites).
      const relPath = getCacheRelPath('/tmp/foo.ts')
      if (typeof relPath !== 'string' || relPath.length === 0) throw new Error('bad relPath')
      // .svelte sources map to .svelte.js cache entries
      const relSvelte = getCacheRelPath('/tmp/foo.svelte')
      if (!relSvelte.endsWith('.svelte.js')) throw new Error(`bad svelte relPath: ${relSvelte}`)
      const dir = getCacheDir()
      if (typeof dir !== 'string' || dir.length === 0) throw new Error('bad cacheDir')
      return true
    },
    info: 'persistentCache path helpers work without mutating the shared cache',
  },
]

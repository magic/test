import type { TestCase } from '#src/types.js'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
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
    fn: (): Record<string, unknown> => ({
      getCacheRelPath,
      writeAtomic,
      loadManifest,
      saveManifest,
      getCachedCompile,
      recordCompile,
      clearCache,
      sweepStaleManifest,
      getCacheDir,
    }),
    expect: has.properties({
      getCacheRelPath: is.fn,
      writeAtomic: is.fn,
      loadManifest: is.fn,
      saveManifest: is.fn,
      getCachedCompile: is.fn,
      recordCompile: is.fn,
      clearCache: is.fn,
      sweepStaleManifest: is.fn,
      getCacheDir: is.fn,
    }),
    info: 'persistentCache exports are functions',
  },
  {
    fn: () => ({
      relPath: getCacheRelPath('/tmp/foo.ts'),
      relSvelte: getCacheRelPath('/tmp/foo.svelte'),
      dir: getCacheDir(),
    }),
    expect: has.properties({
      relPath: 'outside/tmp/foo.ts',
      relSvelte: 'outside/tmp/foo.svelte.js',
      dir: 'node_modules/.magic-test-cache',
    }),
    info: 'getCacheRelPath anchors outside files and maps .svelte to .svelte.js; getCacheDir returns CACHE_DIR',
  },
] satisfies TestCase[]

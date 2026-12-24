import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import { CACHE_DIR } from '#src/constants.js'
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
      // Compare against the CACHE_DIR constant, not the literal default:
      // MAGIC_TEST_CACHE_DIR moves the dir (bench harness, CI), and the
      // constant is frozen at module load. The default-value behaviour is
      // covered env-isolated in test/constants.ts.
      dir: CACHE_DIR,
    }),
    info: 'getCacheRelPath anchors outside files and maps .svelte to .svelte.js; getCacheDir returns CACHE_DIR',
  },
] satisfies Test[]

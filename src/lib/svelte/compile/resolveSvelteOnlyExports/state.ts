/**
 * Shared state + helpers for the svelte-only export compile pipeline.
 * Extracted from src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * Module-level state (memos, in-flight compile map, ALS stores) lives here so
 * the splitter modules (reexport / barrel / transform) share ONE instance per
 * process. Do not duplicate these maps in consumers — dedupe and cycle
 * detection depend on the shared identity.
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import log from '@magic/log'

import fs from '@magic/fs'

import { getCwd } from '../../../../constants.js'
import { LRUCache } from '../../../caches/LRUCache.js'
import { existsCached } from '../../../caches/pathCache.js'
import { getTempFilePath } from '../getTempFilePath.js'
import { resolveFilePath, SHIM_EXTENSION_CANDIDATES } from '../pathUtils.js'
import { computeTempPath } from '../tempFiles.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Resolve $app/* imports to shim files
const shimCache = new LRUCache<string | null>(50)
export const resolveAppImport = async (importPath: string): Promise<string | null> => {
  const cached = shimCache.get(importPath)
  if (cached !== undefined) {
    return cached
  }

  // __dirname is .../svelte/compile/resolveSvelteOnlyExports — the shims live
  // at .../svelte/shims/$app (two levels up from compile).
  const shimBase = path.join(__dirname, '..', '..', 'shims', '$app')
  const shimPath = path.join(shimBase, importPath.slice(5))

  const found = await resolveFilePath(shimPath, SHIM_EXTENSION_CANDIDATES)
  shimCache.set(importPath, found)
  return found
}

// Helper to resolve relative imports to file URLs
export const resolveRelativeToUrl = async (
  relativePath: string,
  baseDir: string,
): Promise<string | undefined> => {
  const absolutePath = path.resolve(baseDir, relativePath)
  const extensions = ['', '.ts', '.js', '.mjs']
  for (const ext of extensions) {
    const withExt = absolutePath + ext
    if (await existsCached(withExt)) {
      try {
        const stat = await fs.stat(withExt)
        if (stat.isDirectory()) {
          const siblingFile = absolutePath + '.js'
          if (await existsCached(siblingFile)) {
            return pathToFileURL(siblingFile).href
          }
          const indexPath = withExt + '/index.js'
          if (await existsCached(indexPath)) {
            return pathToFileURL(indexPath).href
          }
          continue
        }
      } catch {
        continue
      }
      return pathToFileURL(withExt).href
    }
  }
  return undefined
}

export const tmpFileCache = new LRUCache<string>(4096)

export const compiling = new Map<string, Promise<string>>()

// Files currently being compiled on the CALL STACK (per async context). Re-entering
// one from within its own compile (direct or transitive self-import) must not await
// its own pending promise - that self-await deadlocks the event loop. A sibling
// (concurrent, different async context) is NOT treated as a cycle: it safely awaits
// the shared pending compile via the `compiling` map.
export const compileStack = new AsyncLocalStorage<{ active: Set<string> }>()

// Degradation tracking: when a per-export compile times out, the mirror
// barrel gets a `export const X = {}` placeholder. Such a result must NOT
// be written to the persistent resolve-transform cache — that would hide
// the export (silent `X is not a function` in component tests) until the
// cache is cleared. The flag rides in AsyncLocalStorage so the per-export
// catches (deep in the call chain) can signal the cached wrapper.
export const degradedStore = new AsyncLocalStorage<{ hit: boolean }>()

// Per-export compile budget. Under machine load a cold svelte compile of a
// component with a deep graph can take well over 30 s; 90 s keeps the
// deadlock guard without flaking loaded machines into broken barrels.
export const SVELTE_EXPORT_COMPILE_TIMEOUT_MS = 90000

// Race a compile against a timeout WITHOUT leaking the timer: the bare
// `Promise.race([work, timeout])` idiom leaves the timer pending for its full
// duration even when the work settles first, and ref'd timers like that keep
// the process alive long after the run (the CLI would have to hard-kill them
// at exit). Clearing the timer in `finally` covers the timeout, success, and
// rejection paths alike.
export const withCompileTimeout = async <T>(work: Promise<T>, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('compile timeout for ' + label)),
      SVELTE_EXPORT_COMPILE_TIMEOUT_MS,
    )
  })
  try {
    return await Promise.race([work, timeoutPromise])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

export const reentryOutputPath = (p: string): string => {
  if (p.endsWith('.svelte')) {
    return path.join(getCwd(), getTempFilePath(p))
  }
  return computeTempPath(p)
}

// Bound for waiting on a concurrent compile of the same file. A pending that
// never settles means the in-flight compile is (transitively) blocked on us —
// a cross-context cycle, e.g. a re-entry that crosses an async boundary
// dropping the compileStack store (ESM resolve hook / loader context). The
// in-flight compile is an ancestor of our await chain, so breaking by
// returning ITS temp-file URL is safe: it finishes (writing that file) before
// the importer's module graph is evaluated. A plain sibling compile is not an
// ancestor and settles normally — the bound only converts deadlocks into the
// established cycle-break behavior, and bounds any other stall instead of
// hanging the worker (and the whole run) forever.
const PENDING_COMPILE_WAIT_MS = 60_000

export const waitForPendingCompile = async (
  pending: Promise<string>,
  normalized: string,
): Promise<string> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<string>(resolve => {
    timer = setTimeout(() => {
      log.warn(
        `compileOnly: in-flight compile of ${normalized} did not settle within ` +
          `${PENDING_COMPILE_WAIT_MS / 1000}s — breaking the cycle and pointing the importer at its temp file. ` +
          `Set MAGIC_TEST_DDL=1 to trace the wait graph into node_modules/.magic-test-ddl.log.`,
      )
      resolve(reentryOutputPath(normalized))
    }, PENDING_COMPILE_WAIT_MS)
  })
  try {
    return await Promise.race([pending, deadline])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

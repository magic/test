/**
 * Svelte resolution support for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 *
 * Svelte is optional — only required when .svelte files are tested. The
 * availability probe is a synchronous resolution check; the compiler itself
 * is require()d lazily on first use (a cache-warm process never loads it).
 */

import { createRequire } from 'node:module'
import path from 'node:path'

import is from '@magic/types'

import { CACHE_DIR, getCwd } from '../../../constants.js'
import { fileExists, readText } from '../sync/syncFs.js'

// ---------------------------------------------------------------------------
// Svelte availability + lazy compiler
// ---------------------------------------------------------------------------

// Svelte is optional - only required when .svelte files are tested. The
// availability probe is a synchronous resolution check; the compiler itself
// is require()d lazily on first use (a cache-warm process never loads it).
let svelteAvailable = false
try {
  createRequire(import.meta.url).resolve('svelte/compiler')
  svelteAvailable = true
} catch {
  // svelte not installed, svelte-specific blocks will be skipped
}

let svelteCompiler: typeof import('svelte/compiler') | null = null

export const isSvelteAvailable = (): boolean => svelteAvailable

export const getSvelteCompilerSync = (): typeof import('svelte/compiler') | null => {
  if (!svelteAvailable) {
    return null
  }
  if (!svelteCompiler) {
    try {
      // require(esm): svelte/compiler has no top-level await, so Node
      // evaluates it synchronously.
      svelteCompiler = createRequire(import.meta.url)(
        'svelte/compiler',
      ) as typeof import('svelte/compiler')
    } catch {
      return null
    }
  }
  return svelteCompiler
}

// ---------------------------------------------------------------------------
// Svelte browser target (scoped packages)
// ---------------------------------------------------------------------------

// Node's default ESM conditions resolve the bare `svelte` import to the server
// entry (the `default` condition of svelte's package exports), but this
// framework always mounts components with the client runtime. Svelte's runtime
// state (component_context for setContext/getContext, listeners, ...) lives in
// per-module globals, so the whole test graph must share a single client
// instance. When svelte's exports declare a `browser` condition for the
// corresponding subpath (the client variant), resolve to that file instead.
// Driven by svelte's own exports map so it adapts to future svelte versions.

let svelteExportsCache: Record<string, unknown> | null | undefined

export const resolveSvelteBrowserTargetSync = (specifier: string): string | null => {
  if (specifier !== 'svelte' && !specifier.startsWith('svelte/')) {
    return null
  }

  if (svelteExportsCache === undefined) {
    try {
      const pkgPath = path.join(process.cwd(), 'node_modules', 'svelte', 'package.json')
      const pkg = JSON.parse(readText(pkgPath)) as Record<string, unknown>
      svelteExportsCache = is.objectNative(pkg.exports)
        ? (pkg.exports as Record<string, unknown>)
        : null
    } catch {
      svelteExportsCache = null
    }
  }

  const exportsMap = svelteExportsCache
  if (!exportsMap) {
    return null
  }

  const exportsKey = specifier === 'svelte' ? '.' : `.${specifier.slice('svelte'.length)}`
  const entry = exportsMap[exportsKey]
  if (is.objectNative(entry)) {
    const browser = (entry as Record<string, unknown>).browser
    if (is.str(browser)) {
      return path.join(process.cwd(), 'node_modules', 'svelte', browser)
    }
  }

  return null
}

// ---------------------------------------------------------------------------
// Svelte-only package detection (shared gate)
// ---------------------------------------------------------------------------

/*
 * The shared "is this exports entry svelte-only?" gate, used by BOTH
 * resolveRealPackageEntry's guard and the unscoped svelte-only mirror below —
 * they must never drift (one answers the resolution verdict for the cache
 * path, the other performs the hijack for the Node-failure path).
 *
 * Only NODE's conditions disqualify the hijack (import/node/require/default):
 * a package declaring one of them resolves fine under Node and must keep its
 * normal resolution. `browser` and `module` are bundler-only conditions —
 * Node ignores them, so a {svelte, browser} or {svelte, module} package still
 * fails under Node and IS hijacked (compiling its svelte entry is the only
 * way it can load at all).
 *
 * NOTE: the collector-side resolvePackageExport uses a deliberately DIFFERENT
 * list (it includes module/browser as server-safe) — it picks a JS entry for
 * re-export analysis, not a resolution verdict. See the comment there.
 */

export const SERVER_SIDE_CONDITIONS = ['import', 'node', 'require', 'default'] as const

export const isSvelteOnlyConditions = (root: unknown): root is Record<string, unknown> => {
  if (!is.objectNative(root)) {
    return false
  }

  const obj = root as Record<string, unknown>
  return is.str(obj.svelte) && !SERVER_SIDE_CONDITIONS.some(cond => cond in obj)
}

// ---------------------------------------------------------------------------
// Real package entry resolution
// ---------------------------------------------------------------------------

/**
 * Resolve a bare package specifier to an entry file of the REAL node_modules
 * package (not the cache's partial mirror). Handles the exports map (import /
 * module / browser / default conditions) with main/module fallbacks. Returns
 * null when nothing resolvable is found so callers can fall back.
 */
export const resolveRealPackageEntrySync = (specifier: string): string | null => {
  const parts = specifier.split('/')
  const isScoped = specifier.startsWith('@')
  const pkgName = isScoped ? parts.slice(0, 2).join('/') : parts[0]
  const subpath = isScoped ? parts.slice(2).join('/') : parts.slice(1).join('/')
  if (!pkgName) {
    return null
  }
  const pkgDir = path.join(process.cwd(), 'node_modules', pkgName)
  const pkgJsonPath = path.join(pkgDir, 'package.json')
  if (!fileExists(pkgJsonPath)) {
    return null
  }
  let pkg: Record<string, unknown>
  try {
    pkg = JSON.parse(readText(pkgJsonPath)) as Record<string, unknown>
  } catch {
    return null
  }
  const pick = (value: unknown): string | null => {
    if (is.str(value)) {
      return value
    }
    if (is.objectNative(value)) {
      const obj = value as Record<string, unknown>
      for (const cond of ['import', 'module', 'browser', 'default']) {
        if (cond in obj) {
          const picked = pick(obj[cond])
          if (picked) {
            return picked
          }
        }
      }
    }
    return null
  }
  // A svelte-only exports entry is not resolvable by Node — Node rejects
  // such exports maps (ERR_PACKAGE_PATH_NOT_EXPORTED). It must not be
  // silently resolved through the main/module fallback here either: the
  // resolve hook's svelte-only mirror (below) compiles the svelte entry
  // instead, and both paths share the isSvelteOnlyConditions gate so they
  // can never disagree on what is "svelte-only" (.plans/COMPONENTS.md, P1).
  let rel: string | null = null
  const exportsMap = pkg.exports
  if (is.objectNative(exportsMap)) {
    const obj = exportsMap as Record<string, unknown>
    const key = subpath ? `./${subpath}` : '.'
    if (key in obj) {
      if (!subpath && isSvelteOnlyConditions(obj[key])) {
        return null
      }
      rel = pick(obj[key])
    }
  }
  if (!rel && !subpath) {
    rel = pick(pkg.module) || pick(pkg.main)
  }
  if (!rel) {
    return null
  }
  const candidates = [path.join(pkgDir, rel)]
  if (rel.endsWith('.js')) {
    candidates.push(path.join(pkgDir, rel.slice(0, -3) + '.ts'))
    candidates.push(path.join(pkgDir, rel.slice(0, -3) + '.mjs'))
  }
  for (const candidate of candidates) {
    if (fileExists(candidate)) {
      return candidate
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Cache-relative resolution
// ---------------------------------------------------------------------------

/**
 * Resolve a RELATIVE specifier whose parent lives inside CACHE_DIR against
 * the original source location. The cache layout mirrors the source layout
 * (getCacheRelPath: `cwd-relative` under CACHE_DIR, `node_modules_processed`
 * for the node_modules mirror), so a sibling that doesn't exist in the cache
 * (e.g. `../stateLock.js` from CACHE_DIR/test/lib/state/) maps 1:1 back into
 * the real tree.
 *
 * Without this, collector-transformed test files (written to CACHE_DIR by
 * readRecursive.importFile when resolveSvelteOnlyExports rewrites them) lose
 * all of their relative imports: Node resolves them against the cache dir,
 * finds nothing, and the whole test file fails with ERR_MODULE_NOT_FOUND.
 *
 * Returns the resolved source path, or null when the parent is not a
 * mappable cache path (e.g. 'outside/' anchored absolute paths) or the
 * target does not exist — the caller falls through to normal resolution.
 */
export const resolveCacheRelativeSync = (parentURL: string, specifier: string): string | null => {
  const cacheRoot = path.join(getCwd(), CACHE_DIR)
  const cacheRelDir = path.relative(cacheRoot, path.dirname(new URL(parentURL).pathname))
  if (cacheRelDir === 'outside' || cacheRelDir.startsWith('outside' + path.sep)) {
    return null
  }
  let sourceDir: string
  if (cacheRelDir === 'node_modules_processed') {
    sourceDir = path.join(process.cwd(), 'node_modules')
  } else if (cacheRelDir.startsWith('node_modules_processed' + path.sep)) {
    const relDir = path.dirname(cacheRelDir.slice('node_modules_processed'.length + 1))
    sourceDir = path.join(process.cwd(), 'node_modules', ...relDir.split(path.sep))
  } else {
    sourceDir = path.join(process.cwd(), cacheRelDir)
  }
  const base = path.resolve(sourceDir, specifier)
  const candidates = [
    base,
    base + '.ts',
    base + '.js',
    base + '.mjs',
    base + '.svelte.ts',
    base + '.svelte.js',
    base + '.svelte',
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.js$/, '.mjs'),
    path.join(base, 'index.ts'),
    path.join(base, 'index.js'),
    path.join(base, 'index.mjs'),
    path.join(base, 'index.svelte.ts'),
    path.join(base, 'index.svelte.js'),
    path.join(base, 'index.svelte'),
  ]
  for (const candidate of [...new Set(candidates)]) {
    if (fileExists(candidate)) {
      return candidate
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Unscoped svelte-only package resolution (P1)
// ---------------------------------------------------------------------------

// Cache for the unscoped svelte-only-package check (P1): the answer for a
// package name cannot change during a run, and the resolve hook runs for
// EVERY bare import in EVERY worker — re-reading each package.json every
// time would tax the whole module graph for a one-bit answer.
const svelteOnlyPackageCache = new Map<string, string | null>()

export const resolveSvelteOnlyUnscopedPackageSync = (specifier: string): string | null => {
  const cached = svelteOnlyPackageCache.get(specifier)
  if (cached !== undefined) {
    return cached
  }
  let entry: string | null = null
  try {
    const nodeModulesPath = path.join(process.cwd(), 'node_modules', specifier)
    const pkgPath = path.join(nodeModulesPath, 'package.json')
    if (fileExists(pkgPath)) {
      const pkg = JSON.parse(readText(pkgPath)) as {
        exports?: Record<string, { svelte?: string } | undefined>
      }
      const root = pkg.exports?.['.']
      if (isSvelteOnlyConditions(root)) {
        const sveltePath = path.join(nodeModulesPath, root.svelte as string)
        if (fileExists(sveltePath)) {
          entry = sveltePath
        }
      }
    }
  } catch {
    // unparsable package.json — treat as "not svelte-only", fall through
  }
  svelteOnlyPackageCache.set(specifier, entry)
  return entry
}

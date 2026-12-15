import path from 'node:path'

import fs from '@magic/fs'

import { ddlInitWatchdog } from '../svelte/compile/ddl.js'

ddlInitWatchdog()
import type {
  CompileCacheEntry,
  ImportCacheEntry,
  BarrelCacheEntry,
  CssObject,
} from '../../types.js'

import { getCwd } from '../../constants.js'
import { LRUCache } from './LRUCache.js'
import { getCachedCompile } from './persistentCache.js'

// Export LRUCache for external use
export { LRUCache }

// Re-export persistent cache functions
export { clearCache } from './persistentCache.js'

// Shared cache entry type for package exports
export interface PackageExportResolveEntry {
  resolvedPath: string | null
  isSvelteOnly: boolean
  hasSvelteReExports?: boolean
  isSvelteOnlyPackage?: boolean
}

// Unified LRU caches
export const cache = new LRUCache<CompileCacheEntry>(4096)
export const importCache = new LRUCache<ImportCacheEntry>(4096)
export const packageExportCache = new LRUCache<PackageExportResolveEntry>(4096)
export const barrelCache = new LRUCache<BarrelCacheEntry>(4096)

// Unified promise deduplication map
// Keys prefixed: 'barrel:', 'svelte:', 'exports:', 'pkg:', 'resolve:', 'cmgr:'
export const pendingPromises = new Map<string, Promise<unknown>>()

/**
 * Generic cache entry type
 */
interface CacheEntry<T> {
  data: T
  mtime: number
  /** Size alongside mtime — a same-size rewrite inside one mtime tick would
   *  otherwise read as "unchanged" (see SourceVersion in persistentCache). */
  size?: number
}

/**
 * Centralized cache manager for Svelte compilation
 * Handles: promise dedup (shared pendingPromises map), memory cache, disk cache
 */
export class CacheManager<T> {
  private memoryCache = new Map<string, CacheEntry<T>>()

  // Cache stats
  hits = 0
  misses = 0

  /**
   * Get cached result or compile with deduplication
   * Returns result with cache status attached
   */
  async getOrCompile(filePath: string, compileFn: () => Promise<T>): Promise<CachedResult<T>> {
    const absPath = path.isAbsolute(filePath) ? filePath : path.resolve(getCwd(), filePath)
    const key = `cmgr:${absPath}`

    // Check shared promise dedup first
    const pending = pendingPromises.get(key) as Promise<T> | undefined
    if (pending) {
      this.hits++
      const result = await pending
      return { ...result, cacheStatus: { cached: true, source: 'promise' } }
    }

    // Check memory cache
    const cached = this.memoryCache.get(absPath)
    if (cached) {
      try {
        const stats = await fs.stat(absPath)
        if (
          stats.mtimeMs === cached.mtime &&
          (cached.size === undefined || stats.size === cached.size)
        ) {
          this.hits++
          return { ...cached.data, cacheStatus: { cached: true, source: 'memory' } }
        }
      } catch {
        // File might not exist
      }
    }

    // Check disk cache (only for Svelte files with basic result type)
    const diskCached = await this.checkDiskCache(absPath)
    if (diskCached) {
      this.hits++
      const data = diskCached as T
      this.memoryCache.set(absPath, { data, mtime: diskCached.mtime, size: diskCached.size })
      return { ...data, cacheStatus: { cached: true, source: 'disk' } }
    }

    // Need to compile
    this.misses++

    // Create promise BEFORE starting work to prevent concurrent duplicates
    // Identity BEFORE the work. Stat'ing after `compileFn()` pairs whatever the
    // file looks like when the compile finishes with an artifact compiled from
    // whatever it looked like when it started — a rewrite in between (an editor
    // save, a `cp`, a formatter) then reads as "unchanged" for the rest of the
    // process and serves the stale result.
    let versionBefore: { mtimeMs: number; size: number } | undefined

    try {
      versionBefore = await fs.stat(absPath)
    } catch {
      // Missing/unreadable source: the compile below reports the failure
    }

    const compilePromise = (async () => {
      try {
        const result = await compileFn()

        // Store in memory cache
        try {
          const stats = versionBefore ?? (await fs.stat(absPath))
          this.memoryCache.set(absPath, {
            data: result,
            mtime: stats.mtimeMs,
            size: stats.size,
          })
        } catch {
          // Ignore
        }

        // NOTE: no disk write here. The compileFn for the svelte pipeline
        // (compileSvelteWithWrite) is the single owner of the persistent
        // cache entry — a second recordCompile with the bare `result.js`
        // used to overwrite the persisted file and strip its
        // sourceMappingURL line (breaking V8 coverage remapping).
        return result
      } finally {
        pendingPromises.delete(key)
      }
    })()

    pendingPromises.set(key, compilePromise)
    const result = await compilePromise
    return { ...result, cacheStatus: { cached: false, source: null } }
  }

  /**
   * Check disk cache for a compiled Svelte file
   */
  private async checkDiskCache(
    filePath: string,
  ): Promise<{ js: string; css: CssObject | null; mtime: number; size?: number } | null> {
    if (!filePath.endsWith('.svelte')) {
      return null
    }

    // Try persistent cache (hash-based)
    const cached = await getCachedCompile(filePath)
    if (cached) {
      const stats = await fs.stat(filePath)
      return {
        js: cached.js,
        css: cached.css as CssObject | null,
        mtime: stats.mtimeMs,
        size: stats.size,
      }
    }

    return null
  }

  /**
   * Get cache stats
   */
  getStats(): { hits: number; misses: number; hitRate: string } {
    const total = this.hits + this.misses
    const hitRate = total > 0 ? ((this.hits / total) * 100).toFixed(1) : '0.0'
    return { hits: this.hits, misses: this.misses, hitRate }
  }

  /**
   * Reset all caches
   */
  reset(): void {
    for (const key of Array.from(pendingPromises.keys())) {
      if (key.startsWith('cmgr:')) {
        pendingPromises.delete(key)
      }
    }
    this.memoryCache.clear()
    this.hits = 0
    this.misses = 0
  }
}

// Cache status for tracing
export type CacheStatus = {
  cached: boolean
  source: 'memory' | 'disk' | 'promise' | null
}

// Result wrapper that includes cache status
export type CachedResult<T> = T & { cacheStatus?: CacheStatus }

// Global cache manager instance with specific result type
export type SvelteCompileResult = {
  js: string
  css: CssObject | null
  tmpFile: string
  importUrl: string
}
export const cacheManager = new CacheManager<SvelteCompileResult>()

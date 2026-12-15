export interface CacheFile {
    path: string;
    size: number;
    mtime: number;
}
export interface CacheWalk {
    /** Every non-protected file under CACHE_DIR, largest bucket first. */
    files: CacheFile[];
    bytes: number;
    /** Evictable bytes: everything except the manifest/lock/discovery. */
    evictableBytes: number;
    missing: boolean;
}
/**
 * One pass over the cache. Costs a stat per file (~1300 for a project with 436
 * compiled components), which is why the caller decides when it is worth it —
 * the cap check does it on every run, the `--cache` report on demand.
 */
export declare const walkCache: (dir?: string) => Promise<CacheWalk>;
/** Default ceiling. Generous: a real project's cache is single-digit MB. */
export declare const DEFAULT_CACHE_MAX_MB = 512;
export declare const getCacheMaxBytes: () => number;
export interface CacheCapResult {
    enabled: boolean;
    capBytes: number;
    bytes: number;
    /** Bytes seen by the walk, before eviction. */
    seenBytes: number;
    /** Files deleted to get back under the cap (down to half of it, in one batch). */
    evicted: number;
    freedBytes: number;
    /** Manifest entries dropped alongside their artifact. */
    entriesDropped: number;
}
/**
 * Delete the oldest derived files until the cache is back under half the cap.
 *
 * Oldest-first by mtime rather than a true LRU: a hit deliberately does not
 * rewrite the artifact (no mtime churn), so there is no reliable access time
 * to sort by without bookkeeping on the hot path — and any eviction is one
 * miss away from being correct again. Recompiled files get a fresh mtime and
 * survive; what goes first is what has not been touched in the longest.
 *
 * Fire-and-forget by design: a failed sweep must never break a run.
 */
export interface EnforceCacheCapOptions {
    /** Never evict a file newer than this (default: now — nothing is newer). */
    notBefore?: number;
    /** Ceiling in bytes; default MAGIC_TEST_CACHE_MAX_MB (0 disables). */
    capBytes?: number;
    /** Cache dir to act on; default the process cache. Tests point it elsewhere. */
    dir?: string;
}
export declare const enforceCacheCap: (options?: EnforceCacheCapOptions) => Promise<CacheCapResult>;

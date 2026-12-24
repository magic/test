/**
 * Svelte resolution support for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 *
 * Svelte is optional — only required when .svelte files are tested. The
 * availability probe is a synchronous resolution check; the compiler itself
 * is require()d lazily on first use (a cache-warm process never loads it).
 */
export declare const isSvelteAvailable: () => boolean;
export declare const getSvelteCompilerSync: () => typeof import('svelte/compiler') | null;
export declare const resolveSvelteBrowserTargetSync: (specifier: string) => string | null;
export declare const SERVER_SIDE_CONDITIONS: readonly ['import', 'node', 'require', 'default'];
export declare const isSvelteOnlyConditions: (root: unknown) => root is Record<string, unknown>;
/**
 * Resolve a bare package specifier to an entry file of the REAL node_modules
 * package (not the cache's partial mirror). Handles the exports map (import /
 * module / browser / default conditions) with main/module fallbacks. Returns
 * null when nothing resolvable is found so callers can fall back.
 */
export declare const resolveRealPackageEntrySync: (specifier: string) => string | null;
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
export declare const resolveCacheRelativeSync: (parentURL: string, specifier: string) => string | null;
export declare const resolveSvelteOnlyUnscopedPackageSync: (specifier: string) => string | null;

/**
 * Test-file transform: resolve svelte-only package imports/exports in test
 * source code to compiled temp-file URLs — extracted from
 * src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * The transform is pure in (code, sourceDir); the cached wrapper persists
 * results in the resolve-transform disk cache, skipping degraded results
 * (per-export compile timeouts) so the next run retries.
 */
/**
 * Cached wrapper around resolveSvelteOnlyExportsImpl.
 *
 * The transformation is pure in (code, sourceDir), so results are cached on
 * disk keyed by their combined hash. Most test files contain no svelte
 * imports and come out unchanged; the cache lets warm runs skip the full
 * AST parse + package resolution entirely.
 */
export declare const resolveSvelteOnlyExports: (code: string, sourceDir: string) => Promise<string>;

/**
 * Compile a rune-bearing `.svelte.js` module (Svelte 5 runes in plain .js):
 * `compileModule` + import rewriting + the Node transform, written through
 * the shared temp-file layer (computeTempPath: CACHE_DIR mirror layout) so
 * every compile path produces the same artifact location.
 *
 * Shared by the synchronous loader hooks (via the bridge worker — the sync
 * `load`/`resolve` hooks cannot await the async import-resolution stack) and
 * available to async callers directly.
 */
export declare const compileSvelteJs: (resolvedPath: string, source?: string) => Promise<string>;

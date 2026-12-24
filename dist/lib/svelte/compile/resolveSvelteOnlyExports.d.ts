/**
 * Compile a single export of a svelte-only package/barrel to a temp file.
 *
 * Decomposition (2026-12): this file keeps the compile entry point
 * (compileSvelteOnlyExport / Impl — the cycle-break + pending-dedup core);
 * the strategies live in submodules:
 *   - resolveSvelteOnlyExports/state.ts     — shared memos, ALS stores, timeouts
 *   - resolveSvelteOnlyExports/reexport.ts  — JS re-export rewriting
 *   - resolveSvelteOnlyExports/barrel.ts    — on-demand minimal barrels
 *   - resolveSvelteOnlyExports/transform.ts — test-file transform + disk cache
 *
 * All former exports are re-exported here so consumers (tsLoader,
 * readRecursive, resolveAndCompileImport, tests) keep their import paths.
 */
export { writeTempFile } from './tempFiles.js';
export { buildOnDemandSvelteBarrel } from './resolveSvelteOnlyExports/barrel.js';
export { resolveSvelteOnlyExports } from './resolveSvelteOnlyExports/transform.js';
export declare const compileSvelteOnlyExport: (sveltePath: string, sourceDir: string, exportNames?: string[], importChain?: string[]) => Promise<string>;

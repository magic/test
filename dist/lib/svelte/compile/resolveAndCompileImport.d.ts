import type { ResolveAndCompileResult } from '../../../types.js';
/**
 * Resolve an import specifier and produce the module form the loader/
 * processImports can use (compiled temp url, file url, asset url, or a
 * skip/remove directive).
 *
 * Decomposition (OPEN_ISSUES §7 "suggested refactor targets" — one strategy
 * per classifier branch):
 *   - resolveAndCompileImport/resolve.ts  — the resolution phase: # import-map,
 *     $app shims, svelte client, scoped/bare packages, vite aliases, relative
 *     paths, extension/directory/existence normalization, per-specifier memo.
 *   - resolveAndCompileImport/compile.ts  — the compile phase: CSS/asset
 *     classification, on-demand barrel, svelte barrel compile, url
 *     passthroughs, full svelte compile with the cache/lock/persistent-record
 *     pipeline.
 *   - resolveAndCompileImport/svelteOnly.ts — the svelte-only-package and
 *     on-demand-barrel strategies shared by both phases.
 *
 * This module keeps the public entry (trace wrapper), the concurrent-request
 * dedup, and the phase orchestration.
 */
export declare const resolveAndCompileImport: (importPath: string, sourceDir: string, sourceFilePath: string, importChain?: string[], code?: string) => Promise<ResolveAndCompileResult>;

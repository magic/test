/**
 * Compile phase of the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Takes a RESOLVED absolute path (see ./resolve.js) and applies the
 * downstream strategies in order: CSS/asset classification, the env-gated
 * on-demand barrel, the svelte barrel compile, the url passthroughs
 * (non-svelte / missing / circular), and the full svelte compile (cache →
 * compileSvelte → processImports → sourcemap adjust → locked write →
 * persistent record).
 */
import type { ResolveAndCompileResult } from '../../../../types.js';
import type { ResolveCtx } from './resolve.js';
export declare const compileResolvedImport: (ctx: ResolveCtx, resolvedPath: string) => Promise<ResolveAndCompileResult>;

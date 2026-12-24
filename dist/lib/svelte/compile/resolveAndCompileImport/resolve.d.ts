/**
 * Resolution phase of the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Turns an import specifier into either an EARLY result (special cases and
 * package branches that own the whole rewrite: # import-map, $app shims,
 * svelte client, scoped/bare packages, unresolvable aliases) or a fully
 * resolved absolute path (normalization + existence fallbacks applied, then
 * memoized per specifier+sourceDir). The compile phase (./compile.js) owns
 * everything downstream of a resolved path.
 */
import type { ResolveAndCompileResult } from '../../../../types.js';
export type ResolveCtx = {
    importPath: string;
    sourceDir: string;
    sourceFilePath: string;
    importChain: string[];
    code: string | undefined;
};
export type ResolveOutcome = {
    early: ResolveAndCompileResult;
} | {
    resolvedPath: string;
} | {
    unresolved: true;
};
export declare const resolveImportPath: (ctx: ResolveCtx) => Promise<ResolveOutcome>;

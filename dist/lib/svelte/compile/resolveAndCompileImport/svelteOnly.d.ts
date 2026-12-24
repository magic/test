/**
 * Svelte-only-package strategies for the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Shared by the resolution phase (scoped/bare package branches) and the
 * post-resolution phase (the env-gated on-demand barrel check).
 */
import type { ResolveAndCompileResult } from '../../../../types.js';
import type { PackageExportResolve } from '../resolvePackageExport.js';
export declare const isNodeModulesPath: (p: string) => boolean;
/**
 * Shared svelte-only-package handling for scoped/bare imports: svelte-only
 * packages are stubbed, otherwise the import is pointed at an on-demand
 * minimal barrel (MAGIC_TEST_LAZY_BARREL=1) or the compiled export. Returns
 * null when the resolution is not svelte-only (caller falls through to its
 * plain-package handling).
 */
export declare const resolveSvelteOnlyImport: (resolved: PackageExportResolve, importPath: string, sourceDir: string, importChain: string[], code: string | undefined) => Promise<ResolveAndCompileResult | null>;
export declare const maybeOnDemandBarrel: (entryPath: string | null | undefined, sourceDir: string, sourceCode: string | undefined, importPath: string) => Promise<string | null>;

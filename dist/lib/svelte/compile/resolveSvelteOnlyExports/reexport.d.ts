/**
 * JS re-export rewriting for svelte-only barrels — extracted from
 * src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * handleJsWithSvelteReexports walks a .js/.mjs file's export/import graph and
 * rewrites every specifier that lands in a .svelte file (or a svelte-only
 * package) to the compiled temp-file URL, recursively processing .js
 * re-export chains. The compile entry (compileSvelteOnlyExport) lives in the
 * parent module and is imported back here — a runtime-only circular import
 * (ESM live bindings resolve it at call time).
 */
/**
 * Classify a failed svelte-only barrel compile (OPEN_ISSUES §7 P1.1).
 *
 * The old placeholder (`export const X = {}`) turned the real cause into a
 * baffling "X is not a function" at test time, far from the failure — and a
 * NON-timeout compile error was stubbed with no warning at all. `cause` is
 * the message the throwing placeholder carries; `isTimeout` decides whether
 * the transform must be marked degraded (uncached — a retry next run may
 * succeed under less load; a content-addressed cache key would otherwise
 * serve the stub forever for an unchanged source).
 */
export declare const degradedCompileInfo: (sourcePath: string, e: unknown) => {
    cause: string;
    isTimeout: boolean;
};
/**
 * Placeholder export for a degraded compile: callable, and throws the cause
 * WHEN USED, so the failure points at the compile that failed instead of a
 * generic TypeError. Property access behaves like the old `{}` (undefined).
 */
export declare const degradedExportStub: (name: string, cause: string) => string;
export declare const processJsReexport: (absolutePath: string, exportNames: string[] | undefined, visited: Set<string>) => Promise<string>;
export declare const handleJsWithSvelteReexports: (code: string, jsFilePath: string, _sourceDir: string, visited?: Set<string>, exportNames?: string[]) => Promise<string>;

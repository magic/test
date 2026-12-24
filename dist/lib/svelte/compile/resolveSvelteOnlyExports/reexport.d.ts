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
export declare const processJsReexport: (absolutePath: string, exportNames: string[] | undefined, visited: Set<string>) => Promise<string>;
export declare const handleJsWithSvelteReexports: (code: string, jsFilePath: string, _sourceDir: string, visited?: Set<string>, exportNames?: string[]) => Promise<string>;

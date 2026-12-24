/**
 * $app shims and SvelteKit env subpath resolution for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 */
/**
 * Resolve a $app/* import to the built-in shims directory.
 * Returns the absolute shim path or null if no shim exists.
 */
export declare const resolveAppImportSync: (importPath: string) => string | null;
export declare const resolveAppEnvSubpathSync: (importPath: string, sourceFilePath: string) => string | null;

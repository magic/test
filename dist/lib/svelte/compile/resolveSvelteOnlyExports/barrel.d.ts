/**
 * On-demand minimal svelte barrels — extracted from
 * src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 */
/**
 * Build a MINIMAL on-demand barrel for a svelte barrel entry: for each
 * requested export name, resolve it to its `.svelte` file (transitively, via
 * `findSvelteFileForExport`), compile just that file (`compileSvelteOnlyExport`),
 * and emit a wrapper re-exporting only those names. This loads ONLY the
 * components the importer actually touches, instead of the barrel's full graph.
 *
 * Returns the temp file path of the minimal barrel, or null when any requested
 * name cannot be resolved to a unique `.svelte` file (caller must fall back to
 * loading the whole barrel). The wrapper path is deterministic in
 * (entryPath, sorted names) so repeated calls reuse the same file.
 */
export declare const buildOnDemandSvelteBarrel: (entryPath: string, sourceDir: string, importedNames: string[]) => Promise<string | null>;

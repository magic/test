/**
 * Specifier resolution for the browser module graph.
 *
 * Resolves one import specifier, relative to an importing file, to an absolute
 * file path the module server can serve. This is the core primitive of the
 * GraphResolver: the graph walk calls it per import edge.
 *
 * Resolution rules (mirroring the plan's Option B):
 *   - `node:` builtins      → rejected (cannot run in a browser)
 *   - non-JS assets (.css…) → rejected
 *   - relative (`./`, `../`) → resolved against the importer, trying the
 *                              source extensions + `index.*`
 *   - bare / scoped / `#alias` → Node resolution via `createRequire`, which
 *                              honours package.json `exports` / `imports`
 *
 * Returns `{ file }` on success or `{ error }` with an actionable message. The
 * graph walk fails loudly on any `{ error }` before the browser loads, so a
 * missing mapping is never a silent 404.
 */
export type ResolveResult = {
    file: string;
} | {
    error: string;
};
/**
 * Resolve one specifier relative to `importerFile`.
 */
export declare const resolveSpecifier: (specifier: string, importerFile: string) => ResolveResult;

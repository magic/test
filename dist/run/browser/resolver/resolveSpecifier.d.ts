import type { AliasEntry } from '../../../types.js';
/**
 * Specifier resolution for the browser module graph.
 *
 * Resolves one import specifier, relative to an importing file, to an absolute
 * file path the module server can serve. This is the core primitive of the
 * GraphResolver: the graph walk calls it per import edge.
 *
 * Resolution rules:
 *   - `MAGIC_TEST_BROWSER_ALIAS` pairs win over everything (escape hatch for
 *     virtual modules like SvelteKit's `$app/state` — see below)
 *   - the project vite config's `resolve.alias` (seeded via
 *     {@link setProjectAliases}) is consulted next — the browser graph then
 *     resolves like the dev server, no env plumbing needed
 *   - `http(s)://` URLs     → passed through as remote modules (the browser
 *                              fetches them directly; nothing is walked)
 *   - `node:` builtins      → rejected (cannot run in a browser)
 *   - non-JS assets (.css…) → rejected
 *   - relative (`./`, `../`) → resolved against the importer, trying the
 *                              source extensions + `index.*`
 *   - `#` aliases            → matched against the IMPORTER's nearest
 *                              package.json `imports` field (pattern +
 *                              exact, like Node)
 *   - bare / scoped          → node_modules walk UP FROM THE IMPORTER,
 *                              exports/imports conditions honoured
 *
 * Everything is importer-relative ON PURPOSE: `import.meta.resolve` ignores
 * its parent argument in synchronous Node (the package context is always the
 * CALLING module's), so a consumer's own `#imports` aliases and dependency
 * versions would misresolve through it. The walk below mirrors Node's
 * algorithm for the subset a browser test graph needs.
 *
 * Returns `{ file }` for disk-resolved modules, `{ url }` for remote
 * `http(s)` modules, or `{ error }` with an actionable message. The graph walk
 * fails loudly on any `{ error }` before the browser loads, so a missing
 * mapping is never a silent 404.
 */
export type ResolveResult = {
    file: string;
} | {
    url: string;
} | {
    error: string;
};
export declare const setProjectAliases: (entries: AliasEntry[]) => void;
/**
 * Resolve one specifier relative to `importerFile`.
 */
export declare const resolveSpecifier: (specifier: string, importerFile: string) => ResolveResult;

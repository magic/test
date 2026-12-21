/**
 * Resolve a component reference that is neither a filesystem path nor an
 * import-map specifier — a bare package specifier like `svelte-easy-crop` or
 * `@scope/ui` — to an absolute `.svelte` file through the package's svelte
 * export condition.
 *
 * This reuses the collector's own resolver (resolvePackageExport), so the
 * `component:` field, mount() calls and the prewarm all agree on what a
 * packaged component is — including subpath exports (`@scope/ui/Button`
 * pointing at `./Button.svelte`). Svelte-only packages (only a `svelte`
 * condition, no server-side entry) resolve here too: the collector already
 * knows how to find their svelte entry.
 *
 * Returns null when the specifier is path-shaped or does not resolve to a
 * `.svelte` file — callers keep their path semantics, and the resulting
 * not-found error names the specifier the user actually wrote.
 */
export declare const resolveComponentSpecifier: (specifier: string, sourceDir?: string) => Promise<string | null>;

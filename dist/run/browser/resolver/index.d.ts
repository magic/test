/**
 * GraphResolver — walks the browser import graph from an entry file.
 *
 * Resolves every import specifier (relative, bare, scoped, `#`-alias, deep)
 * to an absolute file path via {@link resolveSpecifier}, recursing transitively
 * (including into node_modules). Produces the import map the runner page needs:
 * every bare / scoped / alias specifier → its served `/@fs/` URL.
 *
 * Relative specifiers need no import-map entry — they resolve natively in the
 * browser because served URLs are path-preserving (`/@fs<abs>` keeps the
 * directory structure, so `./sibling.js` from `/@fs/a/b/x.js` resolves to
 * `/@fs/a/b/sibling.js`).
 *
 * Fails loudly on any unresolvable specifier (node: builtin, asset, or a
 * package Node cannot resolve) — never a silent browser 404.
 *
 * Walks static import/export declarations AND dynamic `import()` expressions
 * (ImportExpression nodes, at any nesting depth). Template-literal dynamic
 * imports (`` import(`./x.js`) ``) are not statically resolvable and skipped.
 */
export interface BrowserGraph {
    /** Bare / scoped / alias specifier → served `/@fs/` URL. */
    importMap: Record<string, string>;
}
/** Path-preserving served URL for an absolute file path. */
export declare const urlFor: (absPath: string) => string;
/**
 * Extract module specifiers (static import/export sources + dynamic
 * `import()` arguments) from source code.
 *
 * Uses the framework's oxc-backed {@link parseAst}. A generic recursive walk
 * collects every module-source node (dynamic imports can sit at any depth —
 * inside functions, conditionals, …); only string literals count, so
 * template-literal dynamic imports are skipped (not statically resolvable).
 * Works for both TS and JS.
 */
export declare const getImportSpecifiers: (code: string, filename: string) => string[];
/**
 * Walk the import graph from `entry` and build the import map.
 *
 * @throws on any unresolvable specifier (with the importing file for context).
 */
export declare const buildGraph: (entry: string) => BrowserGraph;

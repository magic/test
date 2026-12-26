/**
 * `browserOnly` — the browser-side complement of `partitionCollection`.
 *
 * Where partition (node side) strips browser leaves out of the collection the
 * node runner executes, `browserOnly` strips node leaves out, keeping only the
 * leaves whose resolved `browser` flag is `true`. Both apply the same rule:
 *
 *   - a node's own `browser` value wins;
 *   - otherwise it inherits the nearest ancestor suite's value;
 *   - default `false`.
 *
 * Suite structure and `beforeAll`/`afterAll` hooks are preserved for any suite
 * that still contains a browser leaf; a suite with no browser leaves is dropped.
 *
 * This module is deliberately **self-contained** — no `node:` and no
 * `@magic/types` imports — so the module server can serve it straight to the
 * browser for the thin slice without needing an import-map entry for it. It is
 * typechecked by the app `tsc` like any other source file, but runs in the
 * browser.
 */
/**
 * Filter a collection down to browser leaves only.
 *
 * Returns the filtered structure (same shape as the input), or `[]` when the
 * collection contains no browser leaves.
 */
export declare const browserOnly: (collection: unknown) => unknown;

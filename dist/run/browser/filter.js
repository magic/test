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
/** Keys that are suite metadata / structure, never named nested suites. */
const META_KEYS = new Set(['beforeAll', 'afterAll', 'fn', 'tests', 'browser']);
/** A non-array, non-null object (local copy — this module stays self-contained). */
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const resolveBrowser = (node, inherited) => {
    const flag = node.browser;
    return typeof flag === 'boolean' ? flag : inherited;
};
const isSuiteLike = (value) => Array.isArray(value) || (isObj(value) && ('tests' in value || 'fn' in value));
/**
 * Filter a collection down to browser leaves only.
 *
 * Returns the filtered structure (same shape as the input), or `[]` when the
 * collection contains no browser leaves.
 */
export const browserOnly = (collection) => {
    const filter = (node, inherited) => {
        if (Array.isArray(node)) {
            const kept = [];
            for (const item of node) {
                const filtered = filter(item, inherited);
                if (filtered !== null) {
                    kept.push(filtered);
                }
            }
            return kept.length > 0 ? kept : null;
        }
        if (!isObj(node)) {
            return null;
        }
        const resolved = resolveBrowser(node, inherited);
        // Leaf: has its own `fn`. Keep only when it resolved to browser.
        if ('fn' in node) {
            return resolved ? node : null;
        }
        // Suite: preserve hooks/meta, recurse, drop when nothing browser remains.
        const result = { ...node };
        let kept = false;
        if (node.tests != null) {
            const filtered = filter(node.tests, resolved);
            if (filtered !== null) {
                result.tests = filtered;
                kept = true;
            }
            else {
                delete result.tests;
            }
        }
        else {
            for (const key of Object.keys(result)) {
                if (META_KEYS.has(key)) {
                    continue;
                }
                const child = result[key];
                if (isSuiteLike(child)) {
                    const filtered = filter(child, resolved);
                    if (filtered !== null) {
                        result[key] = filtered;
                        kept = true;
                    }
                    else {
                        delete result[key];
                    }
                }
            }
        }
        return kept ? result : null;
    };
    return filter(collection, false) ?? [];
};
//# sourceMappingURL=filter.js.map
import fs from 'node:fs';
import { parseAst } from '../../../lib/analysis/parseAst.js';
import { resolveSpecifier } from './resolveSpecifier.js';
/** Path-preserving served URL for an absolute file path. */
export const urlFor = (absPath) => `/@fs${absPath}`;
/**
 * Extract module specifiers (import / export sources) from source code.
 *
 * Uses the framework's oxc-backed {@link parseAst}. Reads each top-level
 * declaration's `source.value`; works for both TS and JS.
 */
export const getImportSpecifiers = (code, filename) => {
    const ast = parseAst(code, filename);
    const sources = [];
    for (const node of ast.body) {
        const value = node.source?.value;
        if (typeof value === 'string') {
            sources.push(value);
        }
    }
    return sources;
};
/**
 * Walk the import graph from `entry` and build the import map.
 *
 * @throws on any unresolvable specifier (with the importing file for context).
 */
export const buildGraph = (entry) => {
    const importMap = {};
    const visited = new Set();
    const queue = [entry];
    while (queue.length > 0) {
        const file = queue.shift();
        if (visited.has(file)) {
            continue;
        }
        visited.add(file);
        const code = fs.readFileSync(file, 'utf8');
        for (const spec of getImportSpecifiers(code, file)) {
            const result = resolveSpecifier(spec, file);
            if ('error' in result) {
                throw new Error(`[browser graph] ${result.error} (imported from ${file})`);
            }
            // Bare / scoped / alias specifiers need an import-map entry; relative
            // ones resolve natively via the path-preserving /@fs/ URL scheme.
            if (!spec.startsWith('./') && !spec.startsWith('../')) {
                importMap[spec] = urlFor(result.file);
            }
            if (!visited.has(result.file)) {
                queue.push(result.file);
            }
        }
    }
    return { importMap };
};
//# sourceMappingURL=index.js.map
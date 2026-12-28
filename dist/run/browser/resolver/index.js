import fs from 'node:fs';
import is from '@magic/types';
import { parseAst } from '../../../lib/analysis/parseAst.js';
import { isArr, isObj } from '../../../lib/guards.js';
import { resolveSpecifier } from './resolveSpecifier.js';
/** Path-preserving served URL for an absolute file path. */
export const urlFor = (absPath) => `/@fs${absPath}`;
/** AST node types whose `source` is a module specifier. */
const MODULE_SOURCE_TYPES = new Set([
    'ImportDeclaration',
    'ExportNamedDeclaration',
    'ExportAllDeclaration',
    'ImportExpression',
]);
/**
 * `importKind` / `exportKind` of a declaration (`'value' | 'type' | …`).
 * Type-only declarations are erased at transpile time and must not enter the
 * browser graph — following them would pull node-only module trees (and the
 * whole type universe) into a page that can never run them.
 */
const kindOf = (node) => {
    const { importKind, exportKind } = node;
    return importKind ?? exportKind;
};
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
export const getImportSpecifiers = (code, filename) => {
    const ast = parseAst(code, filename);
    const sources = [];
    const walk = (node) => {
        if (isArr(node)) {
            for (const item of node) {
                walk(item);
            }
            return;
        }
        if (!isObj(node)) {
            return;
        }
        const source = node.source;
        if (is.str(node.type) &&
            MODULE_SOURCE_TYPES.has(node.type) &&
            kindOf(node) !== 'type' &&
            isObj(source) &&
            source.type === 'Literal' &&
            is.str(source.value)) {
            sources.push(source.value);
        }
        for (const value of Object.values(node)) {
            walk(value);
        }
    };
    walk(ast);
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
        if (file === undefined) {
            break;
        }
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
            // Remote modules: the URL goes straight into the import map — the
            // browser fetches it, the graph walk never touches it.
            if ('url' in result) {
                if (!spec.startsWith('./') && !spec.startsWith('../')) {
                    importMap[spec] = result.url;
                }
                continue;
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
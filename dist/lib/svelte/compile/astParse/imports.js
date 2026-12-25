/**
 * Import extraction over the oxc AST — extracted from
 * src/lib/svelte/compile/astParse.ts.
 */
import is from '@magic/types';
import { parseAst } from '../../../analysis/parseAst.js';
import { getOriginal } from './exports.js';
const getSpecifierString = (spec) => {
    if (spec.type === 'ImportSpecifier') {
        const imported = spec.imported.type === 'Identifier' ? spec.imported.name : String(spec.imported.value || '');
        const local = spec.local.name;
        return imported !== local ? `${imported} as ${local}` : local;
    }
    if (spec.type === 'ImportDefaultSpecifier') {
        return `default as ${spec.local.name}`;
    }
    if (spec.type === 'ImportNamespaceSpecifier') {
        return `* as ${spec.local.name}`;
    }
    return '';
};
/**
 * A declaration or specifier marked `type` is erased at runtime — rewriting it
 * into a value import breaks ESM linking against modules that only provide the
 * name as a type (e.g. `import type { Path } from '$app/types'` → the runtime
 * shim has no `Path` export). `importKind` is optional on the specifier union
 * (ImportNamespaceSpecifier does not declare it), hence the accessor.
 */
const importKindOf = (node) => node.importKind;
/**
 * Value specifiers of an ImportDeclaration: the whole declaration is skipped
 * when it is `import type ...`, and type-marked specifiers are dropped from
 * mixed imports (`import { type A, B }`). When the declaration HAD specifiers
 * but none survived, the whole import is erased at runtime too — return null
 * so callers skip it (an empty specifier list means side-effect import, which
 * is a DIFFERENT thing and must not be conflated).
 */
const valueSpecifiers = (node) => {
    if (importKindOf(node) === 'type') {
        return null;
    }
    const specs = node.specifiers.filter(spec => importKindOf(spec) !== 'type');
    if (node.specifiers.length > 0 && specs.length === 0) {
        return null;
    }
    return specs;
};
const findImportExpressions = (node, code) => {
    const results = [];
    const walk = (n) => {
        if (n.type === 'ImportExpression') {
            const src = n.source;
            const source = src.type === 'Literal' && is.string(src.value) ? src.value : '';
            results.push({
                source,
                originalText: getOriginal(n, code),
            });
        }
        for (const key of Object.keys(n)) {
            if (key === 'type' || key === 'loc' || key === 'range' || key === 'parent') {
                continue;
            }
            const val = n[key];
            if (val && is.object(val) && 'type' in val) {
                walk(val);
            }
            else if (is.array(val)) {
                for (const item of val) {
                    if (item && is.object(item) && 'type' in item) {
                        walk(item);
                    }
                }
            }
        }
    };
    walk(node);
    return results;
};
export const extractImports = (fileInfo) => {
    const { ast, code } = fileInfo;
    const imports = [];
    for (const node of ast.body) {
        if (node.type === 'ImportDeclaration') {
            const specs = valueSpecifiers(node);
            if (specs === null) {
                continue;
            }
            const specifiers = specs.map(s => getSpecifierString(s)).filter(Boolean);
            let type = 'static';
            if (node.specifiers.some(s => s.type === 'ImportNamespaceSpecifier')) {
                type = 'namespace';
            }
            else if (specifiers.length === 0) {
                type = 'sideEffect';
            }
            imports.push({
                type,
                source: node.source.value,
                specifiers,
                originalText: getOriginal(node, code),
            });
        }
        else if (node.type === 'ExportDefaultDeclaration' || node.type === 'ExportNamedDeclaration') {
            // intentionally left blank.
        }
        else {
            const dynamicImports = findImportExpressions(node, code);
            for (const dyn of dynamicImports) {
                imports.push({
                    type: 'dynamic',
                    source: dyn.source,
                    specifiers: [],
                    originalText: dyn.originalText,
                });
            }
        }
    }
    return imports;
};
/**
 * Return the IMPORTED names referenced by a static import from `spec`.
 * For `import { A, B as X } from 'spec'` → ['A','B'] (the source-package export
 * names, not the local aliases). Default import → 'default'; namespace → '*'.
 * This is what must be looked up in the source package's export graph.
 */
export const extractImportedNamesFromCode = (code, spec) => {
    try {
        const ast = parseAst(code);
        const names = [];
        for (const node of ast.body) {
            if (node.type === 'ImportDeclaration' && node.source.value === spec) {
                for (const s of node.specifiers) {
                    if (s.type === 'ImportSpecifier' && importKindOf(s) !== 'type') {
                        const imported = s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value ?? '');
                        if (imported) {
                            names.push(imported);
                        }
                    }
                    else if (s.type === 'ImportDefaultSpecifier') {
                        names.push('default');
                    }
                    else if (s.type === 'ImportNamespaceSpecifier') {
                        names.push('*');
                    }
                }
            }
        }
        return names;
    }
    catch {
        return [];
    }
};
/**
 * Return the imported names of a static import from `spec` ONLY when the import
 * is a pure named import (every specifier is an `ImportSpecifier`); otherwise
 * return null. Pure-named is the only shape that can be safely rewritten to
 * per-export file imports (a default/namespace/side-effect import may touch any
 * export, so it must fall back to loading the whole module).
 */
export const extractPureNamedImportsFromCode = (code, spec) => {
    try {
        const ast = parseAst(code);
        for (const node of ast.body) {
            if (node.type === 'ImportDeclaration' && node.source.value === spec) {
                const specs = valueSpecifiers(node);
                if (specs === null || specs.length === 0) {
                    return null;
                }
                const names = [];
                for (const s of specs) {
                    if (s.type !== 'ImportSpecifier') {
                        return null;
                    }
                    const imported = s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value ?? '');
                    if (!imported) {
                        return null;
                    }
                    names.push(imported);
                }
                return names;
            }
        }
        return null;
    }
    catch {
        return null;
    }
};
/**
 * Synchronously extract imports from code string.
 * Used by processImports for fast, regex-free import extraction.
 */
export const extractImportsSync = (code) => {
    try {
        const ast = parseAst(code);
        const imports = [];
        for (const node of ast.body) {
            if (node.type === 'ImportDeclaration') {
                // Type-only imports are erased at runtime — never rewrite them.
                const specs = valueSpecifiers(node);
                if (specs === null) {
                    continue;
                }
                // Get original text for replacement
                const originalText = code.slice(node.start, node.end);
                // Get source path
                const source = node.source.value;
                // Get specifier string
                let specifiers = '';
                let stub = '';
                let type = 'static';
                const localNames = [];
                const allSpecs = specs;
                if (allSpecs.length === 0) {
                    type = 'sideEffect';
                    specifiers = '';
                    stub = '';
                }
                else if (allSpecs.some(s => s.type === 'ImportNamespaceSpecifier')) {
                    type = 'namespace';
                    for (const spec of allSpecs) {
                        if (spec.type === 'ImportNamespaceSpecifier') {
                            specifiers = `* as ${spec.local.name}`;
                            stub = `${spec.local.name} = {}`;
                            localNames.push(spec.local.name);
                            break;
                        }
                    }
                }
                else {
                    type = 'static';
                    const defaultImports = [];
                    const namedImports = [];
                    for (const spec of allSpecs) {
                        if (spec.type === 'ImportSpecifier') {
                            const imported = spec.imported.type === 'Identifier' ? spec.imported.name : '';
                            const local = spec.local.name;
                            localNames.push(local);
                            namedImports.push(imported !== local ? `${imported} as ${local}` : local);
                        }
                        else if (spec.type === 'ImportDefaultSpecifier') {
                            defaultImports.push(spec.local.name);
                            localNames.push(spec.local.name);
                        }
                    }
                    if (namedImports.length > 0 && defaultImports.length > 0) {
                        // Mixed: import default, { named } from
                        specifiers = `${defaultImports.join(', ')}, { ${namedImports.join(', ')} }`;
                        stub = `${defaultImports.join(', ')} = {}, { ${namedImports.join(', ')} } = {}`;
                    }
                    else if (namedImports.length > 0) {
                        // Only named imports
                        specifiers = `{ ${namedImports.join(', ')} }`;
                        stub = `{ ${namedImports.join(', ')} } = {}`;
                    }
                    else {
                        // Only default imports
                        specifiers = defaultImports.join(', ');
                        stub = `${defaultImports.join(', ')} = {}`;
                    }
                }
                imports.push({
                    specifiers,
                    stub,
                    source,
                    originalText,
                    type,
                    start: node.start,
                    end: node.end,
                    localNames,
                });
            }
        }
        return imports;
    }
    catch {
        return [];
    }
};
//# sourceMappingURL=imports.js.map
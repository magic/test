/**
 * Export-graph analysis over the oxc AST — extracted from
 * src/lib/svelte/compile/astParse.ts.
 */
import { parseAst } from '../../../analysis/parseAst.js';
export const getOriginal = (node, code) => {
    return code.slice(node.start, node.end);
};
export const getDeclarationNames = (decl) => {
    switch (decl.type) {
        case 'FunctionDeclaration':
        case 'ClassDeclaration':
            return decl.id && decl.id.type === 'Identifier' ? [decl.id.name] : [];
        case 'TSDeclareFunction':
            return decl.id && decl.id.type === 'Identifier' ? [decl.id.name] : [];
        case 'VariableDeclaration':
            return decl.declarations.flatMap(d => extractPatternNames(d.id, ''));
        case 'TSInterfaceDeclaration':
        case 'TSTypeAliasDeclaration':
            return decl.id && decl.id.type === 'Identifier' ? [decl.id.name] : [];
        case 'TSEnumDeclaration':
            return decl.id && decl.id.type === 'Identifier' ? [decl.id.name] : [];
        case 'TSModuleDeclaration':
            return decl.id && decl.id.type === 'Identifier' ? [decl.id.name] : [];
        case 'TSTypeParameterDeclaration':
            return decl.params.map(p => p.name.name).filter(Boolean);
        default:
            return [];
    }
};
export const extractPatternNames = (pattern, _code) => {
    if (pattern.type === 'Identifier') {
        return [pattern.name];
    }
    if (pattern.type === 'ArrayPattern') {
        return pattern.elements.flatMap(e => (e ? extractPatternNames(e, _code) : []));
    }
    if (pattern.type === 'ObjectPattern') {
        return pattern.properties.flatMap(p => {
            if (p.type === 'RestElement') {
                return extractPatternNames(p.argument, _code);
            }
            if (p.type === 'Property') {
                return extractPatternNames(p.value, _code);
            }
            return [];
        });
    }
    return [];
};
export const extractExports = (fileInfo) => {
    const { ast, code } = fileInfo;
    const exports = [];
    for (const node of ast.body) {
        if (node.type === 'ExportNamedDeclaration') {
            const originalText = getOriginal(node, code);
            if (node.source) {
                for (const spec of node.specifiers) {
                    if (spec.type === 'ExportSpecifier') {
                        const localName = spec.local.type === 'Identifier' ? spec.local.name : '';
                        const exportedName = spec.exported.type === 'Identifier' ? spec.exported.name : localName;
                        exports.push({
                            name: localName,
                            alias: exportedName !== localName ? exportedName : undefined,
                            source: node.source.value,
                            isType: node.exportKind === 'type',
                            isDefault: false,
                            isBatch: false,
                            originalText,
                        });
                    }
                }
            }
            else if (node.declaration) {
                const names = getDeclarationNames(node.declaration);
                for (const name of names) {
                    exports.push({
                        name,
                        source: null,
                        isType: node.exportKind === 'type',
                        isDefault: false,
                        isBatch: false,
                        originalText,
                    });
                }
            }
            else if (node.specifiers.length > 0) {
                for (const spec of node.specifiers) {
                    if (spec.type === 'ExportSpecifier') {
                        const localName = spec.local.type === 'Identifier' ? spec.local.name : '';
                        const exportedName = spec.exported.type === 'Identifier' ? spec.exported.name : localName;
                        exports.push({
                            name: localName,
                            alias: exportedName !== localName ? exportedName : undefined,
                            source: null,
                            isType: node.exportKind === 'type',
                            isDefault: false,
                            isBatch: false,
                            originalText,
                        });
                    }
                }
            }
        }
        else if (node.type === 'ExportDefaultDeclaration') {
            exports.push({
                name: 'default',
                source: null,
                isType: false,
                isDefault: true,
                isBatch: false,
                originalText: getOriginal(node, code),
            });
        }
        else if (node.type === 'ExportAllDeclaration') {
            const alias = node.exported && node.exported.type === 'Identifier' ? node.exported.name : undefined;
            exports.push({
                name: '*',
                alias,
                source: node.source.value,
                isType: node.exportKind === 'type',
                isDefault: false,
                isBatch: !alias,
                originalText: getOriginal(node, code),
            });
        }
        else if (node.type === 'TSExportAssignment') {
            exports.push({
                name: 'default',
                source: null,
                isType: false,
                isDefault: true,
                isBatch: false,
                originalText: getOriginal(node, code),
            });
        }
    }
    return exports;
};
/**
 * Check if code re-exports from .svelte files.
 * Replaces: SVELTE_REEXPORT_REGEX and SVELTE_DEFAULT_REEXPORT_REGEX
 */
export const getSvelteReexports = (code) => {
    try {
        const ast = parseAst(code);
        const reexports = [];
        for (const node of ast.body) {
            if (node.type === 'ExportNamedDeclaration' && node.source) {
                if (node.source.value.endsWith('.svelte')) {
                    reexports.push({
                        source: node.source.value,
                        originalText: code.slice(node.start, node.end),
                    });
                }
            }
            else if (node.type === 'ExportDefaultDeclaration') {
                // export default from './Foo.svelte' - TSExportAssignment is handled separately
            }
            else if (node.type === 'ExportAllDeclaration' && node.source) {
                if (node.source.value.endsWith('.svelte')) {
                    reexports.push({
                        source: node.source.value,
                        originalText: code.slice(node.start, node.end),
                    });
                }
            }
        }
        return reexports;
    }
    catch {
        return [];
    }
};
/**
 * Check if code has Svelte re-exports.
 * Replaces: SVELTE_REEXPORT_REGEX.test(content) || SVELTE_DEFAULT_REEXPORT_REGEX.test(content)
 */
export const hasSvelteReexports = (code) => {
    return getSvelteReexports(code).length > 0;
};
/**
 * Get all export * from targets.
 * Replaces: EXPORT_STAR_REGEX
 */
export const getExportStarTargets = (code) => {
    try {
        const ast = parseAst(code);
        const targets = [];
        for (const node of ast.body) {
            if (node.type === 'ExportAllDeclaration' && node.source) {
                targets.push(node.source.value);
            }
        }
        return targets;
    }
    catch {
        return [];
    }
};
/**
 * Check if code has export * from statements.
 * Replaces: EXPORT_STAR_REGEX.test(content)
 */
export const hasExportStar = (code) => {
    return getExportStarTargets(code).length > 0;
};
/**
 * Get all export { x } from targets (named re-exports).
 * Replaces: EXPORT_NAMED_REGEX
 */
export const getExportNamedTargets = (code) => {
    try {
        const ast = parseAst(code);
        const targets = [];
        for (const node of ast.body) {
            if (node.type === 'ExportNamedDeclaration' && node.source) {
                targets.push(node.source.value);
            }
        }
        return targets;
    }
    catch {
        return [];
    }
};
//# sourceMappingURL=exports.js.map
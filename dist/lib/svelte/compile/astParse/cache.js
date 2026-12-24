/**
 * Parse + analysis caches for the Svelte compile pipeline — extracted from
 * src/lib/svelte/compile/astParse.ts.
 *
 * One parse per unique code: analyzeCodeSync walks the oxc AST once and
 * derives hasRunes/isCompiled; the LRUs (keyed by content hash / path+hash)
 * make repeated analyses free. SVELTE_RUNE_NAMES lives here because
 * analyzeCodeSync is its only consumer at analysis time; the public rune
 * predicates (hasSvelteRunes/isSvelteCompiled) wrap the cached analysis.
 */
import crypto from 'node:crypto';
import is from '@magic/types';
import { parseAst } from '../../../analysis/parseAst.js';
import { LRUCache } from '../../../caches/LRUCache.js';
import { getSvelteCompiler } from '../../compiler-cache.js';
const MAX_AST_CACHE_SIZE = 500;
const analysisCache = new LRUCache(MAX_AST_CACHE_SIZE);
// Use LRUCache for consistent cache behavior
const astCache = new LRUCache(MAX_AST_CACHE_SIZE);
export const clearAstCache = () => astCache.clear();
const getCacheKey = (code, filePath) => {
    const hash = crypto.createHash('sha256').update(code).digest('hex');
    return `${filePath}:${hash}`;
};
export const extractScriptFromSvelte = async (source) => {
    try {
        const { parse: parseSvelte } = await getSvelteCompiler();
        const ast = parseSvelte(source, { modern: true });
        const parts = [];
        const extractBody = (content) => {
            if (!content || !is.object(content)) {
                return;
            }
            const c = content;
            if (c.body && is.array(c.body)) {
                for (const node of c.body) {
                    if (node && is.object(node) && 'start' in node && 'end' in node) {
                        const n = node;
                        parts.push(source.slice(n.start, n.end));
                    }
                }
            }
        };
        if (ast.module) {
            extractBody(ast.module.content);
        }
        if (ast.instance) {
            extractBody(ast.instance.content);
        }
        return parts.join('\n');
    }
    catch {
        return '';
    }
};
// Valid Svelte 5 rune names (member forms are matched as `$obj.prop`)
const SVELTE_RUNE_NAMES = new Set([
    '$state',
    '$derived',
    '$effect',
    '$props',
    '$bindable',
    '$state.config',
    '$effect.pre',
    '$effect.post',
    '$derived.by',
]);
const analyzeCodeSync = (code) => {
    const ast = parseAst(code);
    let hasRunes = false;
    let isCompiled = false;
    // Check for compiled Svelte at the top level: import * as $ from 'svelte/internal/'
    for (const node of ast.body) {
        if (node.type === 'ImportDeclaration') {
            const nsSpec = node.specifiers.find(s => s.type === 'ImportNamespaceSpecifier');
            if (nsSpec) {
                if (nsSpec.local.name === '$') {
                    if (node.source.value.startsWith('svelte/internal')) {
                        isCompiled = true;
                    }
                }
            }
        }
    }
    const checkNode = (node) => {
        // Check for Svelte runes: $state(), $derived(), etc.
        if (!hasRunes && node.type === 'CallExpression') {
            const callee = node.callee;
            if (callee.type === 'Identifier' && callee.name.startsWith('$')) {
                if (SVELTE_RUNE_NAMES.has(callee.name)) {
                    hasRunes = true;
                }
            }
            // Handle $derived.by, $effect.pre, etc.
            if (callee.type === 'MemberExpression') {
                const obj = callee.object;
                const prop = callee.property;
                if (obj.type === 'Identifier' && obj.name.startsWith('$') && prop.type === 'Identifier') {
                    const fullName = `${obj.name}.${prop.name}`;
                    if (SVELTE_RUNE_NAMES.has(fullName)) {
                        hasRunes = true;
                    }
                }
            }
        }
        // Recurse only if we haven't found runes yet (isCompiled already checked at top level)
        if (!hasRunes) {
            for (const key of Object.keys(node)) {
                if (key === 'type' || key === 'loc' || key === 'range' || key === 'parent') {
                    continue;
                }
                const val = node[key];
                if (val && is.object(val)) {
                    if ('type' in val) {
                        checkNode(val);
                    }
                    else if (is.array(val)) {
                        for (const item of val) {
                            if (item && is.object(item) && 'type' in item) {
                                checkNode(item);
                            }
                        }
                    }
                }
            }
        }
    };
    for (const node of ast.body) {
        checkNode(node);
        if (hasRunes) {
            break;
        }
    }
    return { ast, hasRunes, isCompiled };
};
const analyzeCode = (code) => {
    // Key on a hash of the full code: a prefix key (e.g. the first N chars)
    // collides across different files that share a header, silently serving the
    // wrong hasRunes/isCompiled result.
    const cacheKey = crypto.createHash('sha256').update(code).digest('hex');
    const cached = analysisCache.get(cacheKey);
    if (cached) {
        return cached;
    }
    const analysis = analyzeCodeSync(code);
    analysisCache.set(cacheKey, analysis);
    return analysis;
};
export const parseFile = async (code, filePath) => {
    const cacheKey = getCacheKey(code, filePath);
    const cached = astCache.get(cacheKey);
    if (cached) {
        return cached;
    }
    const isSvelte = filePath.endsWith('.svelte');
    const codeToParse = isSvelte ? await extractScriptFromSvelte(code) : code;
    // Use cached analysis for rune/compiled detection
    const analysis = analyzeCode(codeToParse);
    const result = {
        code: codeToParse,
        ast: analysis.ast,
        filePath,
        hasRunes: analysis.hasRunes,
        isCompiled: analysis.isCompiled,
    };
    astCache.set(cacheKey, result);
    return result;
};
/**
 * Check if code contains Svelte 5 runes using AST parsing.
 * Returns false for already-compiled output (which also has rune calls).
 * Uses cached analysis for efficiency.
 */
export const hasSvelteRunes = (code) => {
    try {
        const { hasRunes, isCompiled } = analyzeCode(code);
        // Compiled output contains runes but doesn't need re-processing
        return hasRunes && !isCompiled;
    }
    catch {
        return false;
    }
};
/**
 * Check if code is compiled Svelte output (has import * as $ from 'svelte/internal/')
 * Uses cached analysis for efficiency.
 */
export const isSvelteCompiled = (code) => {
    try {
        return analyzeCode(code).isCompiled;
    }
    catch {
        return false;
    }
};
//# sourceMappingURL=cache.js.map
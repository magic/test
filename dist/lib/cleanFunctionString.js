import is from '@magic/types';
// Precompiled regex patterns for better performance
const CLEAN_PATTERNS = [
    [/(?:async\s+t\s*=>\s*await\s+)/g, ''],
    [/(?:async\s+t\s*=>\s+)/g, ''],
    [/(?:async\s*\(\s*t\s*\)\s*=>\s*await\s+)/g, ''],
    [/(?:async\s*\(\s*t\s*\)\s*=>\s+)/g, ''],
    [/(?:async\s*\(\s*\)\s*=>\s*await\s+)/g, ''],
    [/(?:async\s*\(\s*\)\s*=>\s+)/g, ''],
    [/(?:async\s*\(\s*\)\s*=>)/g, ''],
    [/(?:t\s*=>\s+)/g, ''],
    [/(?:\(\s*t\s*\)\s*=>\s+)/g, ''],
    [/(?:\(\s*\)\s*=>\s+)/g, ''],
];
/**
 * Node's type stripper (`stripTypeScriptTypes`, mode: 'strip') replaces type
 * annotations with whitespace so line/column positions survive, which leaves
 * arrow parameter lists padded: `(x        , y        ) => x + y`. Collapse
 * that back to `(x, y) => x + y` so cleaned output is stable regardless of
 * which transpiler loaded the file.
 */
export const normalizeArrowParams = (str) => str.replace(/\(([^()]*?)\)(\s*=>)/g, (_match, params, arrow) => {
    const normalized = params
        .replace(/\s*,\s*/g, ', ')
        .replace(/^\s+/, '')
        .replace(/\s+$/, '');
    return `(${normalized})${arrow}`;
});
export const cleanFunctionString = (fn) => {
    if (!fn) {
        return 'false';
    }
    if (is.number(fn) || is.boolean(fn)) {
        return `${fn}`;
    }
    if (is.function(fn)) {
        let str = fn.toString();
        for (const [pattern, replacement] of CLEAN_PATTERNS) {
            str = str.replace(pattern, replacement);
        }
        return normalizeArrowParams(str);
    }
    if (is.object(fn)) {
        let str;
        try {
            str = fn.toString();
        }
        catch {
            return JSON.stringify(fn);
        }
        for (const [pattern, replacement] of CLEAN_PATTERNS) {
            str = str.replace(pattern, replacement);
        }
        return normalizeArrowParams(str);
    }
    return JSON.stringify(fn);
};
//# sourceMappingURL=cleanFunctionString.js.map
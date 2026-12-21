import path from 'node:path';
export const transformForNode = (code, filePath) => transformForNodeWithEdits(code, filePath).code;
export const transformForNodeWithEdits = (code, filePath) => {
    const componentName = path.basename(filePath, '.svelte');
    const safeName = componentName.replace(/[^a-zA-Z0-9]/g, '_') + '$$component';
    /*
     * String.replace semantics: `$$` in a replacement STRING collapses to a
     * single `$` — the long-standing generated name is `Foo$component` (pinned
     * by the tests). A function replacer returns its result verbatim, so apply
     * the collapsing up front to keep the generated identifiers identical.
     */
    const replacement = safeName.replace(/\$\$/g, '$');
    // Svelte emits the anonymous component as `function _unknown_(…)` when it
    // can't infer a name. Only replace the STANDALONE identifier — a naive
    // global replace corrupts user code that merely contains the substring
    // `_unknown_` (e.g. i18n keys like `m.sk_auth_login_unknown_user()`).
    const edits = [];
    const transformed = code.replace(/\b_unknown_\b/g, (match, offset) => {
        edits.push({ start: offset, end: offset + match.length, text: replacement });
        return replacement;
    });
    return { code: transformed, edits };
};
//# sourceMappingURL=transformForNode.js.map
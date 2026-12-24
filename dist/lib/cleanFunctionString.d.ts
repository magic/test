/**
 * Node's type stripper (`stripTypeScriptTypes`, mode: 'strip') replaces type
 * annotations with whitespace so line/column positions survive, which leaves
 * arrow parameter lists padded: `(x        , y        ) => x + y`. Collapse
 * that back to `(x, y) => x + y` so cleaned output is stable regardless of
 * which transpiler loaded the file.
 */
export declare const normalizeArrowParams: (str: string) => string;
export declare const cleanFunctionString: (fn: unknown) => string;

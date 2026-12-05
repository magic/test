/**
 * A check is either a predicate (called with the value) or a literal
 * (compared via is.deep.equal). Typed unknown by design — every value is a
 * valid literal; isPredicate() does the runtime discrimination.
 * (Writing `Predicate | unknown` here would collapse to unknown anyway.)
 */
type Check = unknown;
export declare const property: (key: string, check: Check) => (result: unknown) => boolean;
export declare const properties: (spec: Record<string, Check>) => (result: unknown) => boolean;
export declare const any: (spec: Record<string, Check>) => (result: unknown) => boolean;
export declare const nested: (path: string, check: Check) => (result: unknown) => boolean;
type StringCheck = string | ((value: string) => boolean);
export declare const string: (...substring: StringCheck[]) => (result: unknown) => boolean;
type AffixCheck = string | number | ((value: string) => boolean);
export declare const start: (...prefixes: AffixCheck[]) => (result: unknown) => boolean;
export declare const end: (...suffixes: AffixCheck[]) => (result: unknown) => boolean;
export declare const at: (index: number, check: Check | Check[]) => (result: unknown) => boolean;
export declare const key: (keyName: string) => (result: unknown) => boolean;
export declare const keys: (keyNames: string[]) => (result: unknown) => boolean;
export declare const includes: (...items: unknown[]) => (result: unknown) => boolean;
export declare const oneOf: (...options: unknown[]) => (result: unknown) => boolean;
export declare const matches: (pattern: RegExp) => (result: unknown) => boolean;
export declare const not: {
    property: (key: string, check: unknown) => ((result: unknown) => boolean);
    properties: (spec: Record<string, unknown>) => ((result: unknown) => boolean);
    any: (spec: Record<string, unknown>) => ((result: unknown) => boolean);
    nested: (path: string, check: unknown) => ((result: unknown) => boolean);
    string: (...args: StringCheck[]) => ((result: unknown) => boolean);
    start: (...args: AffixCheck[]) => ((result: unknown) => boolean);
    end: (...args: AffixCheck[]) => ((result: unknown) => boolean);
    at: (index: number, check: unknown) => ((result: unknown) => boolean);
    key: (keyName: string) => ((result: unknown) => boolean);
    keys: (keyNames: string[]) => ((result: unknown) => boolean);
    includes: (...args: unknown[]) => ((result: unknown) => boolean);
    oneOf: (...args: unknown[]) => ((result: unknown) => boolean);
    matches: (pattern: RegExp) => ((result: unknown) => boolean);
};
export declare const has: {
    property: (key: string, check: Check) => (result: unknown) => boolean;
    properties: (spec: Record<string, Check>) => (result: unknown) => boolean;
    any: (spec: Record<string, Check>) => (result: unknown) => boolean;
    nested: (path: string, check: Check) => (result: unknown) => boolean;
    string: (...substring: StringCheck[]) => (result: unknown) => boolean;
    start: (...prefixes: AffixCheck[]) => (result: unknown) => boolean;
    end: (...suffixes: AffixCheck[]) => (result: unknown) => boolean;
    at: (index: number, check: Check | Check[]) => (result: unknown) => boolean;
    key: (keyName: string) => (result: unknown) => boolean;
    keys: (keyNames: string[]) => (result: unknown) => boolean;
    includes: (...items: unknown[]) => (result: unknown) => boolean;
    oneOf: (...options: unknown[]) => (result: unknown) => boolean;
    matches: (pattern: RegExp) => (result: unknown) => boolean;
    not: {
        property: (key: string, check: unknown) => ((result: unknown) => boolean);
        properties: (spec: Record<string, unknown>) => ((result: unknown) => boolean);
        any: (spec: Record<string, unknown>) => ((result: unknown) => boolean);
        nested: (path: string, check: unknown) => ((result: unknown) => boolean);
        string: (...args: StringCheck[]) => ((result: unknown) => boolean);
        start: (...args: AffixCheck[]) => ((result: unknown) => boolean);
        end: (...args: AffixCheck[]) => ((result: unknown) => boolean);
        at: (index: number, check: unknown) => ((result: unknown) => boolean);
        key: (keyName: string) => ((result: unknown) => boolean);
        keys: (keyNames: string[]) => ((result: unknown) => boolean);
        includes: (...args: unknown[]) => ((result: unknown) => boolean);
        oneOf: (...args: unknown[]) => ((result: unknown) => boolean);
        matches: (pattern: RegExp) => ((result: unknown) => boolean);
    };
};
export {};

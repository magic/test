/**
 * Transpile TypeScript source to ES modules.
 *
 * TS 7 runs the compiler in a native process (see lib/tsApi): the first call
 * pays the process spawn, every call is a synchronous round trip to it.
 */
export declare const transpileWithTypescript: (code: string) => string;

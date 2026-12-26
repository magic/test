import type { RawSourceMap } from '../../lib/coverage/types.js';
/**
 * Transpile TypeScript source to ES modules.
 *
 * TS 7 runs the compiler in a native process (see lib/tsApi): the first call
 * pays the process spawn, every call is a synchronous round trip to it.
 */
export declare const transpileWithTypescript: (code: string) => string;
export interface TranspileWithMapResult {
    /** Transpiled ESM code, with an INLINE source map comment appended. */
    outputText: string;
    /** The decoded source map, or null when the compiler produced none. */
    map: RawSourceMap | null;
}
/**
 * Transpile with an INLINE source map (browser serving: no extra .map
 * request, real stack traces in page exceptions).
 *
 * `fileName` anchors the map's `sources` to the real source file, so the
 * coverage pipeline can remap browser V8 ranges back onto it. The map is
 * returned decoded (the served code carries the same map as a data URL).
 */
export declare const transpileWithSourceMap: (code: string, fileName: string) => TranspileWithMapResult;

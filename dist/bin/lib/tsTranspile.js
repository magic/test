import { ModuleKind, ScriptTarget } from 'typescript/sync';
import is from '@magic/types';
import { getTsApi } from '../../lib/tsApi.js';
/**
 * Transpile TypeScript source to ES modules.
 *
 * TS 7 runs the compiler in a native process (see lib/tsApi): the first call
 * pays the process spawn, every call is a synchronous round trip to it.
 */
export const transpileWithTypescript = (code) => {
    const result = getTsApi().transpileModule(code, {
        compilerOptions: {
            target: ScriptTarget.ESNext,
            module: ModuleKind.ESNext,
        },
        reportDiagnostics: false,
    });
    return result.outputText;
};
const INLINE_MAP_RE = /\/\/#\s*sourceMappingURL=data:application\/json(?:;charset=utf-8)?;base64,([A-Za-z0-9+/=]+)\s*$/;
/**
 * Transpile with an INLINE source map (browser serving: no extra .map
 * request, real stack traces in page exceptions).
 *
 * `fileName` anchors the map's `sources` to the real source file, so the
 * coverage pipeline can remap browser V8 ranges back onto it. The map is
 * returned decoded (the served code carries the same map as a data URL).
 */
export const transpileWithSourceMap = (code, fileName) => {
    const result = getTsApi().transpileModule(code, {
        compilerOptions: {
            target: ScriptTarget.ESNext,
            module: ModuleKind.ESNext,
            inlineSourceMap: true,
        },
        fileName,
        reportDiagnostics: false,
    });
    const match = INLINE_MAP_RE.exec(result.outputText);
    let map = null;
    if (match?.[1]) {
        try {
            const parsed = JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'));
            if (parsed && is.str(parsed.mappings)) {
                map = parsed;
            }
        }
        catch {
            map = null;
        }
    }
    return { outputText: result.outputText, map };
};
//# sourceMappingURL=tsTranspile.js.map
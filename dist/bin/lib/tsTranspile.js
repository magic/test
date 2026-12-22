import { ModuleKind, ScriptTarget } from 'typescript/sync';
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
//# sourceMappingURL=tsTranspile.js.map
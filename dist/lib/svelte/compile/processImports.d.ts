import type { CodeEdit } from './adjustSourceMap.js';
export interface ProcessImportsResult {
    code: string;
    /**
     * The rewrites applied to `code`, in `code` coordinates (positions refer to
     * the INPUT string — replacements are applied start-descending, so earlier
     * positions stay valid). Feed them to adjustSourceMap so the component's
     * source map survives the import rewrites (.plans/COMPONENTS.md, P5).
     */
    edits: CodeEdit[];
}
export declare const processImports: (code: string, sourceFilePath: string, importChain?: string[], 
/** Bypass the (filePath, code-hash) result cache. Used when re-running
 *  resolution after known-bad external state (e.g. a compiled dependency
 *  artifact was deleted) — the cached rewrite would still point at the
 *  stale artifacts even though the source code is unchanged. */
force?: boolean) => Promise<string>;
export declare const processImportsWithEdits: (code: string, sourceFilePath: string, importChain?: string[], force?: boolean) => Promise<ProcessImportsResult>;

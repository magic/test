import type { CodeEdit } from './adjustSourceMap.js';
export interface TransformForNodeResult {
    code: string;
    /** The renames applied, in `code` coordinates (see ProcessImportsResult). */
    edits: CodeEdit[];
}
export declare const transformForNode: (code: string, filePath: string) => string;
export declare const transformForNodeWithEdits: (code: string, filePath: string) => TransformForNodeResult;

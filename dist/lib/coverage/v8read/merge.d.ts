/**
 * Coverage normalization + merging — extracted from src/lib/coverage/v8read.ts.
 *
 * A faithful port of @bcoe/v8-coverage's mergeProcessCovs: scripts are
 * grouped by URL, functions by root range, and matching functions are merged
 * structurally with range trees (counts are summed over matching spans).
 */
import type { V8FunctionCoverage, V8ScriptCoverage } from '../types.js';
export declare const normalizeFunctionCov: (funcCov: V8FunctionCoverage) => void;
export declare const normalizeScriptCov: (scriptCov: V8ScriptCoverage) => void;
export declare const deepNormalizeScriptCov: (scriptCov: V8ScriptCoverage) => void;
/**
 * Returns a string representation of the root range of the function.
 * Functions with the same root range are considered matching across runs.
 */
export declare const stringifyFunctionRootRange: (funcCov: V8FunctionCoverage) => string;
/**
 * Merges matching function coverages (same root range span) by merging their
 * range trees: deltas are summed, children are matched by start offset and
 * split at shared boundaries.
 */
export declare const mergeFunctionCovs: (funcCovs: V8FunctionCoverage[]) => V8FunctionCoverage | undefined;
/**
 * Merges matching script coverages (same url) across processes.
 * Functions are matched by root range; block-level granularity wins over
 * function-level granularity.
 */
export declare const mergeScriptCovs: (scriptCovs: V8ScriptCoverage[]) => V8ScriptCoverage | undefined;

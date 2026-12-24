/**
 * Coverage normalization + merging — extracted from src/lib/coverage/v8read.ts.
 *
 * A faithful port of @bcoe/v8-coverage's mergeProcessCovs: scripts are
 * grouped by URL, functions by root range, and matching functions are merged
 * structurally with range trees (counts are summed over matching spans).
 */
import { RangeTree, compareRangeCovs, mergeRangeTrees } from './tree.js';
export const normalizeFunctionCov = (funcCov) => {
    if (funcCov.ranges.length === 0)
        return;
    funcCov.ranges.sort(compareRangeCovs);
    const tree = RangeTree.fromSortedRanges(funcCov.ranges);
    tree.normalize();
    funcCov.ranges = tree.toRanges();
};
export const normalizeScriptCov = (scriptCov) => {
    scriptCov.functions.sort((a, b) => {
        const aRoot = a.ranges[0] ?? { startOffset: -1, endOffset: -1, count: 0 };
        const bRoot = b.ranges[0] ?? { startOffset: -1, endOffset: -1, count: 0 };
        return compareRangeCovs(aRoot, bRoot);
    });
};
export const deepNormalizeScriptCov = (scriptCov) => {
    for (const funcCov of scriptCov.functions) {
        normalizeFunctionCov(funcCov);
    }
    normalizeScriptCov(scriptCov);
};
/**
 * Returns a string representation of the root range of the function.
 * Functions with the same root range are considered matching across runs.
 */
export const stringifyFunctionRootRange = (funcCov) => {
    const rootRange = funcCov.ranges[0];
    if (!rootRange)
        return '\0\0';
    return `${rootRange.startOffset.toString(10)};${rootRange.endOffset.toString(10)}`;
};
/**
 * Merges matching function coverages (same root range span) by merging their
 * range trees: deltas are summed, children are matched by start offset and
 * split at shared boundaries.
 */
export const mergeFunctionCovs = (funcCovs) => {
    if (funcCovs.length === 0) {
        return undefined;
    }
    else if (funcCovs.length === 1) {
        const merged = funcCovs[0];
        normalizeFunctionCov(merged);
        return merged;
    }
    const functionName = funcCovs[0].functionName;
    const trees = [];
    for (const funcCov of funcCovs) {
        // assert: `fn.ranges.length > 0`
        // assert: `fn.ranges` is sorted
        trees.push(RangeTree.fromSortedRanges(funcCov.ranges));
    }
    // assert: `trees.length > 0`
    const mergedTree = mergeRangeTrees(trees);
    mergedTree.normalize();
    const ranges = mergedTree.toRanges();
    const isBlockCoverage = !(ranges.length === 1 && ranges[0].count === 0);
    const merged = { functionName, ranges, isBlockCoverage };
    // assert: `merged` is normalized
    return merged;
};
/**
 * Merges matching script coverages (same url) across processes.
 * Functions are matched by root range; block-level granularity wins over
 * function-level granularity.
 */
export const mergeScriptCovs = (scriptCovs) => {
    if (scriptCovs.length === 0) {
        return undefined;
    }
    else if (scriptCovs.length === 1) {
        const merged = scriptCovs[0];
        deepNormalizeScriptCov(merged);
        return merged;
    }
    const first = scriptCovs[0];
    const scriptId = first.scriptId;
    const url = first.url;
    const rangeToFuncs = new Map();
    for (const scriptCov of scriptCovs) {
        for (const funcCov of scriptCov.functions) {
            const rootRange = stringifyFunctionRootRange(funcCov);
            let funcCovs = rangeToFuncs.get(rootRange);
            if (funcCovs === undefined ||
                // if the entry in rangeToFuncs is function-level granularity and
                // the new coverage is block-level, prefer block-level.
                (!funcCovs[0].isBlockCoverage && funcCov.isBlockCoverage)) {
                funcCovs = [];
                rangeToFuncs.set(rootRange, funcCovs);
            }
            else if (funcCovs[0].isBlockCoverage && !funcCov.isBlockCoverage) {
                // if the entry in rangeToFuncs is block-level granularity, we should
                // not append function level granularity.
                continue;
            }
            funcCovs.push(funcCov);
        }
    }
    const functions = [];
    for (const funcCovs of rangeToFuncs.values()) {
        const merged = mergeFunctionCovs(funcCovs);
        if (merged)
            functions.push(merged);
    }
    const merged = { scriptId, url, functions };
    normalizeScriptCov(merged);
    return merged;
};
//# sourceMappingURL=merge.js.map
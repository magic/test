/**
 * Range trees for merging V8 coverage — extracted from
 * src/lib/coverage/v8read.ts.
 *
 * A faithful port of @bcoe/v8-coverage's range-tree merge: ranges of a
 * single function form a proper nesting tree where `delta` is the count
 * difference to the parent (count = parentCount + delta).
 */
import type { V8Range } from '../types.js';
/** ascending startOffset, then descending endOffset (pre-order) */
export declare const compareRangeCovs: (a: V8Range, b: V8Range) => number;
/**
 * A tree of ranges where `delta` is the count difference to the parent
 * (count = parentCount + delta). Ranges of a single function form a proper
 * nesting tree.
 */
export declare class RangeTree {
    start: number;
    end: number;
    delta: number;
    children: RangeTree[];
    constructor(start: number, end: number, delta: number, children: RangeTree[]);
    /** @precondition `ranges` are well-formed and pre-order sorted */
    static fromSortedRanges(ranges: V8Range[]): RangeTree;
    normalize(): void;
    /**
     * Splits this tree at `value` into the left part (this) and the right part
     * (returned).
     * @precondition `tree.start < value && value < tree.end`
     * @return RangeTree Right part
     */
    split(value: number): RangeTree;
    /** The range coverages of the tree, pre-order sorted. */
    toRanges(): V8Range[];
}
export declare class RangeTreeWithParent {
    parentIndex: number;
    tree: RangeTree;
    constructor(parentIndex: number, tree: RangeTree);
}
export declare class StartEvent {
    offset: number;
    trees: RangeTreeWithParent[];
    constructor(offset: number, trees: RangeTreeWithParent[]);
    static compare(a: StartEvent, b: StartEvent): number;
}
export declare class StartEventQueue {
    private queue;
    private nextIndex;
    private pendingOffset;
    private pendingTrees;
    constructor(queue: StartEvent[]);
    static fromParentTrees(parentTrees: RangeTree[]): StartEventQueue;
    setPendingOffset(offset: number): void;
    pushPendingTree(tree: RangeTreeWithParent): void;
    next(): StartEvent | undefined;
}
/**
 * @precondition Same `start` and `end` for all the trees
 */
export declare const mergeRangeTrees: (trees: RangeTree[]) => RangeTree;
export declare const mergeRangeTreeChildren: (parentTrees: RangeTree[]) => RangeTree[];

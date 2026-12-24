/**
 * Istanbul-style FileCoverage merge machinery — extracted from
 * src/lib/coverage/convert.ts.
 */
import type { FileCoverage } from '../types.js';
/** `start.line|start.column|end.line|end.column`, istanbul's merge key */
export declare const keyFromLoc: (loc: {
    start: {
        line: number;
        column: number;
    };
    end: {
        line: number;
        column: number;
    };
}) => string;
/**
 * The narrowest `map` item that fully contains `item` (istanbul's
 * findNearestContainer): closer before-distance wins, then closer
 * after-distance. Returns the item's key or null.
 */
export declare const findNearestContainer: <T>(item: {
    start: {
        line: number;
        column: number;
    };
    end: {
        line: number;
        column: number;
    };
}, map: Map<string, T>, getLoc: (x: T) => {
    start: {
        line: number;
        column: number;
    };
    end: {
        line: number;
        column: number;
    };
} | null) => string | null;
export type Hits = number | number[];
export declare const addHits: <H extends Hits>(aHits: H, bHits: H) => H;
/**
 * istanbul-lib-coverage's mergeProp: items are keyed by location; equal keys
 * sum their hits, and an item missing on one side inherits the hits of the
 * narrowest container from the other side. The result is re-indexed in
 * order: all of a's items, then the new items from b.
 */
export declare const mergeProp: <M, H extends Hits>(aHits: Record<string, H>, aMap: Map<string, M>, bHits: Record<string, H>, bMap: Map<string, M>, itemKey: (item: M) => string, getLoc: (item: M) => {
    start: {
        line: number;
        column: number;
    };
    end: {
        line: number;
        column: number;
    };
} | null) => [Record<string, H>, Map<string, M>];
/**
 * Merges one FileCoverage into a map of FileCoverage keyed by path, using
 * istanbul-lib-coverage merge semantics (position-based matching, container
 * hit inheritance, `all` replacement).
 */
export declare const mergeFileCoverage: (map: Map<string, FileCoverage>, fc: FileCoverage) => void;
/**
 * Collapses function entries that describe the same function twice.
 *
 * `mergeCoverageSection` keys entries by exact position
 * (start line | start column | end line | end column). The same source file is
 * routinely covered by two compilations — loaded directly by the tests, and
 * again as the `dist` build remapped through its source map — and those two
 * remaps can describe one function with slightly different columns. The exact
 * keys then differ, the merge keeps BOTH, and the file ends up with a function
 * listed twice: one entry with the real hit count and one with a phantom `0`.
 *
 * That silently understates the function metric, and it is indistinguishable
 * from genuinely uncovered code in the report.
 *
 * Within a single original file, a function name anchored at one start line IS
 * that function — two entries cannot both be correct. So collapse entries that
 * agree on name and start line, keeping the highest hit count and the widest
 * location. Names repeated on DIFFERENT lines are left alone: that is a method
 * reused across objects, which is legitimate.
 */
export declare const collapseDuplicateFunctions: (fc: FileCoverage) => void;
export declare const toMap: <M>(rec: Record<string, M>) => Map<string, M>;
export declare const fromMap: <M>(m: Map<string, M>) => Record<string, M>;

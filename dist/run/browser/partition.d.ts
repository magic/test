import type { TestCollection } from '../../types.js';
export interface PartitionResult {
    /** Collection with browser leaves removed — what node runs (`[]` if none). */
    nodeTests: TestCollection;
    /** True if at least one leaf resolved to `browser: true`. */
    hasBrowser: boolean;
    /** Number of browser leaves (reporting). */
    browserCount: number;
}
export declare const partitionCollection: (collection: TestCollection) => PartitionResult;

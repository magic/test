type PromiseResult<T> = {
    status: 'fulfilled' | 'rejected';
    value?: T;
    reason?: unknown;
};
export interface LimitedOptions<T> {
    /**
     * Human-readable name for an item, used in every timeout/stall message.
     * Without it the collector could only report
     * `unknown: Error: Task timeout for: [object Object]` — the walk-entry object
     * stringified — which made CI logs useless for finding the offending file.
     */
    label?: (item: T, index: number) => string;
    /** Per-item wall-clock ceiling in ms (default: MAGIC_TEST_DISCOVERY_TIMEOUT / 30 s). */
    itemTimeoutMs?: number;
    /**
     * Abort the batch when NOTHING completes for this long while items are in
     * flight (default: MAGIC_TEST_STALL_TIMEOUT / 90 s). This is the watchdog
     * that tells "slow but moving" apart from "wedged".
     */
    stallTimeoutMs?: number;
    /** How often an item's deadline may be extended while the batch progresses. */
    maxExtensions?: number;
}
export declare const DEFAULT_ITEM_TIMEOUT: number;
export declare const DEFAULT_STALL_TIMEOUT: number;
export declare const DEFAULT_MAX_EXTENSIONS = 100;
/**
 * Bounded-concurrency async map where no single slow item can hang the run
 * forever, and no item is dropped without being reported.
 *
 * Three guards, in order of how often they matter:
 *
 *  1. Extension — when an item's budget expires while OTHER items are still
 *     completing, the item is slow (typically: queued behind siblings on a
 *     CPU-limited container), not stuck. Its deadline is re-armed, up to
 *     maxExtensions times. A cold `npm ci` on a 1-CPU runner used to produce a
 *     wall of timeouts exactly because this distinction did not exist.
 *  2. Item timeout — an item that expires while nothing else is progressing
 *     fails on its own, labelled, with elapsed time and how much of it was
 *     actual CPU (starved vs genuinely hung).
 *  3. Stall watchdog — if NOTHING completes for stallTimeoutMs while items are
 *     in flight, every in-flight item is rejected with the full in-flight list.
 *     Armed for that long after the last completion, not polled: the abort lands
 *     on the timeout instead of on the next tick after it.
 *
 * The task promise can never be cancelled, so late settlements are swallowed by
 * the in-flight map: results are written exactly once.
 */
export declare const limitedPromiseAllSettled: <T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>, options?: LimitedOptions<T> | number) => Promise<PromiseResult<R>[]>;
export {};

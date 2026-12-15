export const DEFAULT_ITEM_TIMEOUT = parseInt(process.env.MAGIC_TEST_DISCOVERY_TIMEOUT || '30000', 10);
export const DEFAULT_STALL_TIMEOUT = parseInt(process.env.MAGIC_TEST_STALL_TIMEOUT || '90000', 10);
export const DEFAULT_MAX_EXTENSIONS = 100;
/**
 * Race a promise against a timer without leaving an unhandled rejection behind:
 * the promise is wrapped into a result object, so a task that settles AFTER its
 * timeout (the usual case — nothing can cancel a dynamic import) resolves
 * quietly instead of crashing the process.
 */
const raceTimeout = async (promise, ms) => {
    let timer;
    const wrapped = promise.then((value) => ({ status: 'value', value }), (reason) => ({ status: 'error', reason }));
    try {
        return await Promise.race([
            wrapped,
            new Promise(resolve => {
                timer = setTimeout(() => resolve({ status: 'timeout' }), ms);
            }),
        ]);
    }
    finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
};
/** CPU time burned process-wide between two process.cpuUsage() samples, in ms. */
const cpuDeltaMs = (start, end) => (end.user - start.user + (end.system - start.system)) / 1000;
const formatMs = (ms) => ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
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
export const limitedPromiseAllSettled = async (items, limit, fn, options = {}) => {
    const opts = typeof options === 'number' ? { itemTimeoutMs: options } : (options ?? {});
    const itemTimeoutMs = opts.itemTimeoutMs ?? DEFAULT_ITEM_TIMEOUT;
    const stallTimeoutMs = opts.stallTimeoutMs ?? DEFAULT_STALL_TIMEOUT;
    const maxExtensions = opts.maxExtensions ?? DEFAULT_MAX_EXTENSIONS;
    const labelFn = opts.label ?? ((_item, index) => `#${index}`);
    const results = [];
    const inFlight = new Map();
    /** Lets the stall watchdog end an await that would otherwise run for minutes. */
    const stallRejectors = new Map();
    let lastProgressAt = Date.now();
    let stallError;
    const finish = (index, result) => {
        if (!inFlight.has(index)) {
            // already settled: by a timeout, the watchdog, or the task itself
            return;
        }
        inFlight.delete(index);
        stallRejectors.delete(index);
        results[index] = result;
        lastProgressAt = Date.now();
        armStallWatchdog();
    };
    const timeoutReason = (label, entry, extensions) => {
        const elapsed = Date.now() - entry.startedAt;
        const cpuMs = cpuDeltaMs(entry.cpuStart, process.cpuUsage());
        // process.cpuUsage() is process-wide: a high number means "the process was
        // busy, this item was queued behind real work", a low one means "this item
        // was blocked on something that never answered".
        const diagnosis = cpuMs >= elapsed / 2
            ? `burned ${formatMs(cpuMs)} of CPU - CPU-bound or queued behind other work`
            : `only ${formatMs(cpuMs)} of CPU - blocked (IO, lock or a hung import)`;
        return new Error(`Timed out after ${formatMs(elapsed)}: ${label} (${diagnosis}; extended ${extensions}×; ` +
            `budget ${formatMs(itemTimeoutMs)}, see MAGIC_TEST_DISCOVERY_TIMEOUT)`);
    };
    const processItem = async (item, index) => {
        let label = `#${index}`;
        try {
            label = labelFn(item, index);
        }
        catch {
            // a broken label must never take the batch down
        }
        const entry = { label, startedAt: Date.now(), cpuStart: process.cpuUsage() };
        inFlight.set(index, entry);
        armStallWatchdog();
        // Start immediately and swallow late rejections: after a timeout nothing can
        // cancel the task, and an unhandled rejection would kill the process.
        const task = (async () => fn(item, index))();
        task.catch(() => undefined);
        // Raced alongside the task so the stall watchdog can end this await at once
        // instead of waiting out a task that can never be cancelled.
        const stalled = new Promise((_, reject) => {
            stallRejectors.set(index, reject);
        });
        stalled.catch(() => undefined);
        let extensions = 0;
        let result = await raceTimeout(Promise.race([task, stalled]), itemTimeoutMs);
        // Extend while the batch is still making progress: the item is slow (or
        // queued behind siblings on a CPU-limited container), not stuck. Once
        // progress stops, the stall watchdog rejects it within stallTimeoutMs - that
        // watchdog, not this counter, is the real bound.
        while (result.status === 'timeout' &&
            !stallError &&
            extensions < maxExtensions &&
            Date.now() - lastProgressAt < stallTimeoutMs) {
            extensions++;
            result = await raceTimeout(Promise.race([task, stalled]), itemTimeoutMs);
        }
        if (result.status === 'value') {
            finish(index, { status: 'fulfilled', value: result.value });
        }
        else if (result.status === 'error') {
            finish(index, { status: 'rejected', reason: result.reason });
        }
        else {
            finish(index, { status: 'rejected', reason: timeoutReason(label, entry, extensions) });
        }
    };
    /*
     * Stall watchdog: armed for `stallTimeoutMs` after the LAST progress and
     * re-armed by every completion, so it fires exactly when nothing has
     * completed for that long.
     *
     * This used to be a poll (`setInterval` at stallTimeoutMs/4, floor 250ms).
     * A poll adds its own granularity to every abort — up to a quarter of the
     * timeout on top of the timeout, 5s of it at the default — and it has to keep
     * waking the loop even while the batch is healthy. Arming on progress makes
     * the bound the bound, and a healthy batch costs no wakeups at all.
     */
    let stallTimer;
    const armStallWatchdog = () => {
        if (stallTimer) {
            clearTimeout(stallTimer);
            stallTimer = undefined;
        }
        // Nothing in flight (yet or anymore): nothing to watch.
        if (inFlight.size === 0 || stallError) {
            return;
        }
        stallTimer = setTimeout(onStall, stallTimeoutMs);
        // Never keeps a worker alive on its own.
        stallTimer.unref();
    };
    const onStall = () => {
        stallTimer = undefined;
        if (inFlight.size === 0 || stallError) {
            return;
        }
        const idle = Date.now() - lastProgressAt;
        if (idle < stallTimeoutMs) {
            // Progress landed between arming and firing — watch again.
            armStallWatchdog();
            return;
        }
        const labels = [...inFlight.values()].map(e => e.label);
        stallError = new Error(`Collection stalled: no test file completed for ${formatMs(idle)} with ${inFlight.size} ` +
            `file(s) in flight: ${labels.join(', ')}`);
        for (const [index] of inFlight) {
            // End the await first (the task itself can never be cancelled), then
            // record the result. No logging here: the collector reports every
            // rejected file, and printing twice buries the real error.
            stallRejectors.get(index)?.(stallError);
            finish(index, { status: 'rejected', reason: stallError });
        }
    };
    armStallWatchdog();
    try {
        const running = [];
        let next = 0;
        const consume = () => {
            while (running.length < limit && next < items.length && !stallError) {
                const currentIndex = next++;
                const item = items[currentIndex];
                if (item === undefined) {
                    continue;
                }
                const task = processItem(item, currentIndex).then(() => {
                    const at = running.indexOf(task);
                    if (at >= 0) {
                        running.splice(at, 1);
                    }
                    consume();
                });
                running.push(task);
            }
        };
        consume();
        while (running.length > 0) {
            await Promise.race(running);
            consume();
        }
    }
    finally {
        if (stallTimer) {
            clearTimeout(stallTimer);
            stallTimer = undefined;
        }
    }
    // Backstop: every index must carry a result (holes read as "missing file"
    // downstream and would reintroduce the silent-drop bug).
    for (let i = 0; i < items.length; i++) {
        if (!results[i]) {
            results[i] = { status: 'rejected', reason: new Error('Task did not settle') };
        }
    }
    return results;
};
//# sourceMappingURL=limitedPromiseAllSettled.js.map
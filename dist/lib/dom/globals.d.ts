import type { Document as HappyDocument, Window as HappyWindow } from 'happy-dom';
export declare const SHARED_WINDOW_KEY: unique symbol;
export declare const define: (target: Record<string | symbol, unknown>, key: string | symbol, value: unknown) => void;
/**
 * True when the process's setTimeout global is the tracked wrapper installed
 * by initGlobals (as opposed to the raw window methods or node natives).
 * Used by the svelte mount path, which must not overwrite them — doing so
 * would silently disable timer tracking for the rest of the run (every
 * main-thread component mount hit this).
 */
export declare const hasTrackedTimerGlobals: () => boolean;
export declare const TIMER_STATE_KEY: unique symbol;
export type TimerScope = {
    /**
     * Run fn with this scope as the active timer context. Timers scheduled
     * inside (including in promises and nested timer callbacks) are recorded
     * in this scope's bucket, not any outer scope's.
     */
    run: <T>(fn: () => T) => T;
    /**
     * Clear every timer recorded in this bucket (via the installed
     * clearTimeout/clearInterval, so already-fired and already-cleared IDs are
     * no-ops) and return how many were cleared. Safe to call once at the
     * boundary the scope covers (test end / suite end).
     */
    end: () => number;
};
export declare const beginTimerScope: () => TimerScope;
/**
 * End-of-run backstop: unref (not clear) every ID still pending in the
 * process-wide registry, so the process can exit naturally. Called by the
 * CLI after the run — by then per-test/per-suite scopes have already cleared
 * what they owned; anything left here escaped scoping (module-top-level
 * schedules, timers created through replaced globals) and is no longer live
 * test work. Returns how many IDs were processed.
 */
export declare const releaseDomHandles: () => number;
/** @internal test helper — how many DOM timers are currently tracked */
export declare const trackedDomTimerCount: () => number;
/**
 * Timeout diagnostic (OPEN_ISSUES §8 P4): is the DOM's timer system alive?
 *
 * happy-dom's FileReader drives `#readFile` through `window.setTimeout`
 * (bound to the tracked global timers); under CPU contention those timers can
 * starve and the read never resolves — the P4 suspect for load-related 30s
 * timeouts. Called ONLY from the timeout failure path (runTestCore): schedule
 * a 0ms timer on the shared window and race it against a real-time budget.
 * 'starved' => the window's timer system did not fire within the budget.
 */
export declare const probeDomTimerHealth: (budgetMs?: number) => Promise<'ok' | 'starved' | 'no-dom'>;
/**
 * The Node-native global for `key`, captured before the DOM build replaced
 * it — or `undefined` when the build never replaced it (then the current
 * global IS the native one; callers can fall back to it).
 */
export declare const getPristineGlobal: <T = unknown>(key: string) => T | undefined;
/**
 * Set up the DOM globals for this process (see file header): EAGER build by
 * default (the happy-dom window exists before any test module is imported —
 * no File/Blob brand race), tracked timer wrappers + lazy getters when
 * MAGIC_TEST_LAZY_DOM=1 opts into the deferred build. Idempotent. Called by
 * the import paths (index.ts, importFileInWorker.ts, readRecursive.ts,
 * tsLoader.ts, node-test-runner.ts).
 *
 * MAGIC_TEST_LAZY_DOM=1 → arm lazy getters, build on first DOM access.
 * MAGIC_TEST_EAGER_DOM=1 → no-op (eager is the default now).
 */
export declare const armDomLazy: () => void;
export declare const initGlobals: () => {
    window: HappyWindow;
    document: HappyDocument;
};
/**
 * Replace requestAnimationFrame/cancelAnimationFrame on globalThis and the
 * happy-dom window with no-ops (rAF resolves to 0, callbacks never fire).
 *
 * Already-queued frames still fire once — setImmediate is not cancelable
 * through the patch. Idempotent: a second call does not clobber the captured
 * originals. Freeze is process-wide within a worker; call unfreezeRaf() when
 * the suite that needed it is done, or rely on worker isolation.
 */
export declare const freezeRaf: () => void;
/**
 * Restore the requestAnimationFrame/cancelAnimationFrame originals captured
 * by freezeRaf. No-op when rAF is not frozen or when freezeRaf captured
 * nothing (never happens in practice — the guard keeps the pair symmetric).
 */
export declare const unfreezeRaf: () => void;

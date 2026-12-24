import type { WrappedTest } from '../../types.js';
type RunTestCoreOptions = {
    /** Unique test key (for timeout + logging). */
    key: string;
    /** The test to run (fn, expect, runs, timeout, after are read from it). */
    test: WrappedTest;
    /** Runs fn once and returns its result (handles component mounting, etc.). */
    invoke: () => Promise<unknown>;
    /**
     * Error logger. Optional because worker threads have no visible output —
     * the main thread passes a real logger, workers pass nothing.
     */
    logError?: (code: string, info: Record<string, unknown>) => void;
};
type RunTestCoreResult = {
    result: unknown;
    pass: boolean;
    exp: unknown;
    expString: unknown;
    afterError?: unknown;
    duration?: number;
};
/**
 * Timeout diagnostics (OPEN_ISSUES §8 P4): when a test times out, report
 * WHICH link of the DOM I/O chain was still in flight —
 *  - pending native image decodes (@napi-rs/canvas contention suspect), and
 *  - the health of happy-dom's window timer scheduler (the mechanism
 *    FileReader's #readFile runs on — starvation suspect).
 * Best-effort: never throws, never changes the failure. Returns '' when
 * there is nothing to report (non-timeout error, no DOM, no pending work).
 * Exported for direct unit testing.
 */
export declare const collectTimeoutDiagnostics: (e: unknown) => Promise<string>;
/**
 * Shared test-execution core: the `runs` loop, expectation evaluation,
 * timeout, and after-hook handling used by BOTH the main-thread path
 * (run/test.ts) and the worker path (runTestFnInWorker.ts).
 *
 * Keeping this in one place ensures the two paths can't diverge.
 */
export declare const runTestCore: (options: RunTestCoreOptions) => Promise<RunTestCoreResult>;
export {};

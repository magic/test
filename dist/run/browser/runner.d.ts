import type { Suite, TestResult } from '../../types.js';
/**
 * Browser test runner — the node-side orchestrator for `browser: true` tests.
 *
 * `run()` partitions each collected file (partition.ts) and hands the keys of
 * files that contain browser leaves here. For each file:
 *
 *   1. build the import graph (test file + runtime + filter),
 *   2. serve it on an ephemeral loopback file server (on-the-fly TS transpile),
 *   3. open a page in ONE headless Chromium (launched lazily, once per run),
 *   4. poll `__MAGIC_TEST_DONE__`, read the JSON results,
 *   5. convert them to node-shaped `TestResult`s + a `Suite` so they merge,
 *      print, and count exactly like node results.
 *
 * The browser is resolved via resolveBrowser (Chromium → Chrome → Edge). When
 * none is found: `MAGIC_TEST_BROWSER_MISSING=skip` skips (node results still
 * stand), the default fails loudly — the summary always accounts for the
 * browser tests either way (a synthetic failure per file).
 *
 * Never throws: harness-level problems come back as `outcome.error` (or
 * `outcome.skipped`) so run() can fold them into the exit code.
 */
/** Env: what to do when no browser is found (`fail` default | `skip`). */
export declare const BROWSER_MISSING_ENV = "MAGIC_TEST_BROWSER_MISSING";
/** Env: page timeout in ms (default 120000). */
export declare const BROWSER_TIMEOUT_ENV = "MAGIC_TEST_BROWSER_TIMEOUT";
export interface BrowserRunOptions {
    /** Max ms to wait for a page to finish (default: env or 120000). */
    pageTimeout?: number;
    /** Launch the browser with a visible window (debugging). */
    headed?: boolean;
    /** Explicit browser binary (overrides discovery; still validated). */
    browserPath?: string;
    /** Extra Chromium flags (appended to the defaults). */
    args?: string[];
}
export interface BrowserRunOutcome {
    /** One Suite per file (flat TestResult[] inside), for printSuite + totals. */
    suites: Suite[];
    /** All raw results, for mergeResults (counters + reporting). */
    results: TestResult[];
    /** True when no browser was found AND the skip policy is active. */
    skipped: boolean;
    /** Harness-level error (browser missing/invalid, launch failed). */
    error?: string;
}
/** Synthetic failure so the summary accounts for a file that never ran. */
export declare const synthesizeFailure: (fileKey: string, message: string) => TestResult;
/**
 * Normalize parsed browser results to the node TestResult shape.
 *
 * JSON.stringify DROPS undefined values, so a key like `expString` can be
 * MISSING after the round-trip — and reporting guards test `'expString' in
 * obj` (isDetailedTestResult). Re-materialize every key explicitly; pkg and
 * parent default to the file key (the runtime sets them from the context, but
 * never trust a hand-rolled collection).
 */
export declare const normalizeResults: (results: TestResult[], fileKey: string) => TestResult[];
export declare const toSuite: (fileKey: string, results: TestResult[], durationMs: number) => Suite;
/**
 * Run every file key (a `TestSuites` record key — a path relative to
 * `test/`) in a real browser.
 *
 * Never throws: problems come back via `outcome.error` / `outcome.skipped`.
 */
export declare const runBrowserFiles: (fileKeys: string[], options?: BrowserRunOptions) => Promise<BrowserRunOutcome>;

import type { V8ProcessCoverage, V8ScriptCoverage } from '../../lib/coverage/types.js';
import type { Suite, TestResult } from '../../types.js';
import { type ServedTranspilation } from './server.js';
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
 * The browser is resolved via resolveBrowser (Chromium → Chrome → Edge, then
 * already-downloaded caches). When none is found: `MAGIC_TEST_BROWSER_MISSING=skip`
 * skips (node results still stand), `MAGIC_TEST_BROWSER_DOWNLOAD=1` / `--browser-download`
 * downloads a cached Chromium via @puppeteer/browsers, the default fails loudly
 * — the summary always accounts for the browser tests either way (a synthetic
 * failure per file).
 *
 * Never throws: harness-level problems come back as `outcome.error` (or
 * `outcome.skipped`) so run() can fold them into the exit code.
 */
/** Env: what to do when no browser is found (`fail` default | `skip`). */
export declare const BROWSER_MISSING_ENV = "MAGIC_TEST_BROWSER_MISSING";
export declare const BROWSER_ARGS_ENV = "MAGIC_TEST_BROWSER_ARGS";
/** Env: page timeout in ms (default 120000). */
export declare const BROWSER_TIMEOUT_ENV = "MAGIC_TEST_BROWSER_TIMEOUT";
/**
 * Minimal concurrency pool: run `fn` over `items` with at most `limit` in
 * flight; results come back in INPUT order (each worker writes its slot by
 * index). Used to run browser files in parallel pages without unbounded
 * renderer processes.
 */
export declare const runPool: <T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>) => Promise<R[]>;
export interface BrowserRunOptions {
    /** Max ms to wait for a page to finish (default: env or 120000). */
    pageTimeout?: number;
    /** Launch the browser with a visible window (debugging). */
    headed?: boolean;
    /** Explicit browser binary (overrides discovery; still validated). */
    browserPath?: string;
    /** Extra Chromium flags (appended to the defaults; env:
     *  MAGIC_TEST_BROWSER_ARGS, whitespace-separated — e.g. WebGPU in
     *  headless: "--enable-unsafe-webgpu --use-angle=swiftshader"). */
    args?: string[];
    /** Max files in flight at once (default 8). Each page is a renderer
     *  process; unbounded parallelism on a large browser suite would balloon
     *  memory. Result order is preserved regardless. */
    concurrency?: number;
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
 * Convert the page's V8 script coverage into the node NODE_V8_COVERAGE
 * process-coverage format, so the existing pipeline (loadCoverage ->
 * convertScript -> istanbul merge) consumes browser coverage unchanged.
 *
 * The mapping: a browser script url is `http://host/@fs<abs>`; the file
 * server recorded every served file (requested path -> resolved disk file +
 * inline source map + line lengths). Each covered script becomes a
 * `file://<resolved>` entry (loadCoverage converts file:// urls to absolute
 * paths), and TS files contribute a source-map-cache entry keyed by the same
 * absolute path — convertScript then remaps the V8 ranges onto the original
 * source exactly like it does for node coverage.
 */
export declare const buildBrowserCoverageDoc: (scripts: V8ScriptCoverage[], served: Map<string, ServedTranspilation>, origin: string) => V8ProcessCoverage;
/**
 * Write a browser coverage document into the NODE_V8_COVERAGE directory so
 * the parent's report pass (after the child exits) picks it up alongside the
 * node coverage files. No-op when coverage is not enabled.
 */
export declare const writeBrowserCoverage: (doc: V8ProcessCoverage) => boolean;
/**
 * Normalize parsed browser results to the node TestResult shape.
 *
 * The input is `unknown[]` (raw `JSON.parse` output): every field is
 * re-validated, never trusted. JSON.stringify DROPS undefined values, so a
 * key like `expString` can be MISSING after the round-trip — and reporting
 * guards test `'expString' in obj` (isDetailedTestResult). Re-materialize
 * every key explicitly; pkg and parent default to the file key (the runtime
 * sets them from the context, but never trust a hand-rolled collection).
 */
export declare const normalizeResults: (results: unknown[], fileKey: string) => TestResult[];
export declare const toSuite: (fileKey: string, results: TestResult[], durationMs: number) => Suite;
/**
 * Run every file key (a `TestSuites` record key — a path relative to
 * `test/`) in a real browser.
 *
 * Never throws: problems come back via `outcome.error` / `outcome.skipped`.
 */
export declare const runBrowserFiles: (fileKeys: string[], options?: BrowserRunOptions) => Promise<BrowserRunOutcome>;

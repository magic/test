/**
 * Browser runtime — executes the browser-filtered test collection inside a
 * real browser and publishes results to `globalThis`
 * (`__MAGIC_TEST_RESULTS__` / `__MAGIC_TEST_RESULTS_JSON__` /
 * `__MAGIC_TEST_DONE__` / `__MAGIC_TEST_ERROR__`) for the CDP driver to poll.
 *
 * Browser-safe: no `node:` imports. The only imports are the pure,
 * browser-servable helpers shared with the node runner, so comparison and
 * key/msg semantics CANNOT diverge between the two paths:
 *
 *   - `evaluateTestResult` — predicate / array-of-predicates / deep-equal
 *   - `cleanFunctionString` — builds `msg`
 *   - `getTestKey` — builds `key`
 *
 * The runner page wires this up (see server.ts `fileRunnerHtml`):
 *
 *   import { runPage } from '<runtime>'
 *   import testCollection from '<entry>'
 *   import { browserOnly } from '<filter>'
 *   runPage(browserOnly(testCollection), { pkg, parent, timeout })
 *
 * The walk mirrors the node runner (run/suite.ts + run/test.ts +
 * run/lib/runTestCore.ts + run/lib/wrapTest.ts):
 *
 *   - array                 -> items are leaves (`fn`) or nested suites
 *   - object with `fn`      -> a single leaf
 *   - object with `tests`   -> a suite (hooks + children), same ctx
 *   - object without those  -> named nested suites (suite-like non-meta keys)
 *
 * Supported semantics: suite `beforeAll` (returned cleanup runs after the
 * suite) / `afterAll`, suite `beforeEach`/`afterEach` (sequential around each
 * test), per-test `before` (receives the test, may return a cleanup) /
 * `after`, `runs`, per-test `timeout` (falls back to the context default).
 * Hook errors are logged and do NOT flip pass/fail — mirroring node, where a
 * throwing `before` is logged (E_TEST_BEFORE) and the test still runs.
 *
 * NOT supported (by design):
 *   - `component` — Svelte component tests are node-only; a browser leaf with
 *     `component` fails with an explicit error.
 *   - `__isolate` — isolation is a node-worker concern; browser tests already
 *     run in a real browser. Warns once and runs.
 */
export interface BrowserTestResult {
    /** The actual output of the test. */
    result: unknown;
    /** Cleaned stringified version of the test function. */
    msg: string;
    /** Whether the test passed. */
    pass: boolean;
    /** The parent suite/group name. */
    parent: string;
    /** The test name. */
    name: string;
    /** The expected value (evaluated). */
    expect: unknown;
    /** Stringified expectation (or raw value if not a function). */
    expString: unknown;
    /** Unique test key. */
    key: string;
    /** package.json name field (the test file key). */
    pkg?: string;
    /** Extra metadata or documentation. */
    info?: string;
    /** Duration of the test in milliseconds. */
    duration?: number;
}
export interface RunPageOptions {
    /** Test file key (pkg at the top level — mirrors run()'s `pkg: name`). */
    pkg?: string;
    /** Top-level parent (mirrors run()'s `parent: name`). */
    parent?: string;
    /** Default per-test timeout in ms (test.timeout wins). */
    timeout?: number;
}
/**
 * Run a (browser-filtered) collection and publish results.
 *
 * Sets `__MAGIC_TEST_DONE__ = true` exactly once, even on error (via
 * `__MAGIC_TEST_ERROR__`), so the driver never waits on a dead page.
 */
export declare const runPage: (collection: unknown, options?: RunPageOptions) => Promise<void>;

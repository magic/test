/**
 * Browser runtime — executes the browser-filtered test collection inside a real
 * browser and publishes results to `globalThis` (`window.__MAGIC_TEST_*`) for
 * the CDP driver to poll.
 *
 * Browser-safe: no `node:` imports, no framework imports. The runner page wires
 * this up:
 *
 *   import { runPage } from '/runtime.js'
 *   import testCollection from '/test.js'
 *   import { browserOnly } from '/filter.js'
 *   runPage(browserOnly(testCollection))
 *
 * Thin-slice scope: walk the (already `browserOnly`-filtered) collection, run
 * each leaf's `fn`, compare against `expect`/`is` (predicate function, or JSON
 * deep-equal), and collect one result per leaf. Suite hooks (`beforeAll` /
 * `afterAll`), `runs`, and per-test `timeout` are handled in the full
 * implementation; the trivial slice test needs none of them.
 */
export interface BrowserTestResult {
    key: string;
    name: string;
    pass: boolean;
    msg: string;
    result: unknown;
    expect: unknown;
    error?: string;
}
/**
 * Run a (browser-filtered) collection and publish results.
 *
 * Sets `__MAGIC_TEST_DONE__ = true` exactly once, even on error (via
 * `__MAGIC_TEST_ERROR__`), so the driver never waits on a dead page.
 */
export declare const runPage: (collection: unknown) => Promise<void>;

import is from '@magic/types';
import log from '@magic/log';
import { toCleanError, ERRORS } from '../../lib/index.js';
import { describePendingImageDecodes } from '../../lib/dom/image.js';
import { probeDomTimerHealth } from '../../lib/dom/globals.js';
import { withSvelteKitStore } from '../../lib/sveltekit.js';
import { evaluateTestResult } from './evaluateTestResult.js';
import { getTestTimeout } from './getTestTimeout.js';
import { withTimeout } from './withTimeout.js';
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
export const collectTimeoutDiagnostics = async (e) => {
    const message = is.instance(e, Error) ? e.message : String(e);
    if (!message.includes('timed out')) {
        return '';
    }
    const parts = [];
    const decodes = describePendingImageDecodes();
    if (decodes) {
        parts.push(decodes);
    }
    const timerHealth = await probeDomTimerHealth();
    if (timerHealth !== 'no-dom') {
        parts.push(`dom timer probe: ${timerHealth}`);
    }
    return parts.join('; ');
};
/**
 * Shared test-execution core: the `runs` loop, expectation evaluation,
 * timeout, and after-hook handling used by BOTH the main-thread path
 * (run/test.ts) and the worker path (runTestFnInWorker.ts).
 *
 * Keeping this in one place ensures the two paths can't diverge.
 */
export const runTestCore = async (options) => {
    const { key, test, invoke, logError } = options;
    const { after, expect, runs = 1, timeout } = test;
    const timeoutMs = getTestTimeout(timeout);
    const startTime = process.hrtime.bigint();
    let result;
    let exp;
    let expString;
    const results = [];
    for (let i = 0; i < runs; i++) {
        let res;
        try {
            // when the tested project has SvelteKit, run the test inside a mocked
            // request store so server hooks (sequence, error, getEvent, ...) work
            res = await withTimeout(Promise.resolve(withSvelteKitStore(invoke)), timeoutMs, key);
        }
        catch (e) {
            // P4 instrumentation: a timed-out test gets a one-line stderr report of
            // what was still in flight (visible in BOTH the main and worker paths —
            // workers pass no logError, hence the direct log.warn, not the payload).
            const diagnostics = await collectTimeoutDiagnostics(e).catch(() => '');
            if (diagnostics) {
                log.warn(`[timeout-diagnostics] ${key}: ${diagnostics}`);
            }
            logError?.(ERRORS.E_TEST_FN, {
                testKey: key,
                testName: test.name,
                parent: test.parent,
                error: toCleanError(e),
                ...(diagnostics ? { diagnostics } : {}),
            });
            results.push({ res, pass: false });
            continue;
        }
        try {
            const evalResult = await evaluateTestResult(res, expect);
            const runPass = evalResult.pass;
            results.push({ res, pass: runPass, exp: evalResult.exp, expString: evalResult.expString });
            if (!runPass) {
                result = res;
                exp = evalResult.exp;
                expString = evalResult.expString;
            }
        }
        catch (e) {
            logError?.(ERRORS.E_TEST_EXPECT, {
                testKey: key,
                testName: test.name,
                parent: test.parent,
                error: toCleanError(e),
            });
            results.push({ res, pass: false });
        }
    }
    const pass = results.every(r => r.pass);
    if (pass && results.length > 0) {
        result = runs > 1 ? results.map(r => r.res) : results[0].res;
        const lastExp = results[results.length - 1];
        exp = lastExp?.exp;
        expString = lastExp?.expString;
    }
    let afterError = null;
    if (is.function(after)) {
        try {
            await after();
        }
        catch (e) {
            afterError = toCleanError(e);
            logError?.(ERRORS.E_TEST_AFTER, {
                testKey: key,
                testName: test.name,
                parent: test.parent,
                error: afterError,
            });
        }
    }
    const endTime = process.hrtime.bigint();
    const durationMs = Number(endTime - startTime) / 1_000_000;
    return { result, pass, exp, expString, afterError, duration: durationMs };
};
//# sourceMappingURL=runTestCore.js.map
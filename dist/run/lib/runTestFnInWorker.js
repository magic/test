import is from '@magic/types';
import { toCleanError } from '../../lib/index.js';
import { isolation } from '../isolation.js';
import { executeTest } from './executeTest.js';
import { prepareTest } from './prepareTest.js';
import { runTestCore } from './runTestCore.js';
/**
 * Worker-side test execution: runs `before`, the shared runTestCore (fn +
 * expectation + timeout + after), and `afterCleanup` outside the isolation
 * scope. No error logging — worker output is not visible in the parent.
 *
 * Component tests mount exactly like the main-thread path (executeTest):
 * isolated component tests run in a worker (testNeedsIsolation), so the
 * worker must provide the same { target, component, unmount, css } context —
 * otherwise such a test runs against an undefined target.
 */
export const runTestFnInWorker = async (test, key) => {
    const { before } = test;
    const { componentFile, componentProps, componentContext } = prepareTest(test);
    let afterCleanupError = null;
    const isolatedResult = await isolation.executeIsolated(key, async () => {
        let afterCleanup;
        let innerAfterCleanupError = null;
        if (is.function(before) || is.promise(before)) {
            try {
                const result = is.function(before) ? await before(test) : await before;
                if (is.function(result)) {
                    afterCleanup = result;
                }
            }
            catch (e) {
                innerAfterCleanupError = toCleanError(e);
            }
        }
        const core = await runTestCore({
            key,
            test,
            invoke: () => executeTest(test.fn, key, componentFile, componentProps, componentContext),
        });
        return {
            result: core.result,
            pass: core.pass,
            exp: core.exp,
            expString: core.expString,
            afterCleanup,
            afterCleanupError: innerAfterCleanupError,
            afterError: core.afterError,
            duration: core.duration,
        };
    });
    if (isolatedResult.afterCleanup) {
        try {
            await isolatedResult.afterCleanup();
        }
        catch (e) {
            afterCleanupError = toCleanError(e);
        }
    }
    return {
        result: isolatedResult.result,
        pass: isolatedResult.pass,
        exp: isolatedResult.exp,
        expString: isolatedResult.expString,
        afterCleanupError: isolatedResult.afterCleanupError || afterCleanupError,
        afterError: isolatedResult.afterError,
        duration: isolatedResult.duration,
    };
};
//# sourceMappingURL=runTestFnInWorker.js.map
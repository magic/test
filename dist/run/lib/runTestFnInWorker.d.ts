import type { WrappedTest } from '../../types.js';
type RunFnResult = {
    result: unknown;
    pass: boolean;
    exp: unknown;
    expString: unknown;
    afterCleanupError: unknown;
    afterError: unknown;
    duration?: number;
};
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
export declare const runTestFnInWorker: (test: WrappedTest, key: string) => Promise<RunFnResult>;
export {};

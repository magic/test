#!/usr/bin/env node
import type { WrappedTest, TestHooks, TestItem, TestObject } from '../types.js';
/**
 * A nested suite entry: an object with `tests` and no `fn` — the unit
 * runner's runTest delegates these to runSuite. The native runner registers
 * them as nested describe() blocks with their own hooks.
 */
export interface NestedSuite {
    tests: TestItem[];
    hooks: TestObject;
}
/**
 * A converted test entry. `suite` is set instead of a runnable `fn` when the
 * source entry was a nested suite object (see NestedSuite).
 */
export interface RunnerTestItem extends TestItem {
    suite?: NestedSuite;
}
/**
 * Internal suite type for node-test-runner
 */
export interface RunnerSuite {
    name: string;
    tests: RunnerTestItem[];
    hooks: TestHooks | Record<string, unknown>;
}
declare const discoveredFiles: string[];
export declare const scanDir: (dir: string) => Promise<void>;
export declare const extractExport: (filePath: string) => Promise<Record<string, unknown> | null>;
/**
 * Files that failed to import during discovery (native runner).
 *
 * Same contract as the unit runner: a dropped test file fails the run instead
 * of quietly reducing coverage. Opt out with MAGIC_TEST_ALLOW_PARTIAL=1.
 */
export declare const collectionErrors: Array<{
    file: string;
    error: unknown;
}>;
export declare const getCollectionErrors: () => Array<{
    file: string;
    error: unknown;
}>;
/** Test hook: drop recorded import errors (module state shared by a suite). */
export declare const resetCollectionErrorsForTests: () => void;
/**
 * Report dropped files as failing node:test cases (named by file), so
 * `node --test` exits non-zero with the file and the import error in the
 * output. Runs before the suites are registered.
 */
export declare const registerCollectionErrors: () => void;
export declare const getTestName: (testObj: WrappedTest, filePath: string, index: number) => string;
export declare const convertTest: (testObj: WrappedTest, filePath: string, index: number) => Promise<TestItem>;
/**
 * `suiteKey` is the name the unit runner knows this suite under (the file's
 * record key) — it is what the single-test FN filter matches against. Omit
 * it for suites the unit runner never runs under any name (named exports).
 *
 * `lazyWarnings` optionally collects the labels of function values found
 * where tests are expected (they are skipped, not expanded — the caller
 * warns from the collected labels; see processFile). Direct callers that
 * omit it get the silent skip.
 */
export declare const convertSuite: (tests: unknown, filePath: string, suiteKey?: string, lazyWarnings?: string[]) => Promise<RunnerTestItem[]>;
export declare const processFile: (filePath: string) => Promise<RunnerSuite[]>;
declare const main: () => Promise<void>;
export { discoveredFiles };
export default main;

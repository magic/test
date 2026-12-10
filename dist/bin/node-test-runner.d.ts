#!/usr/bin/env node
import type { WrappedTest, TestHooks, TestItem } from '../types.js';
/**
 * Internal suite type for node-test-runner
 */
export interface RunnerSuite {
    name: string;
    tests: TestItem[];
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
export declare const convertSuite: (tests: unknown, filePath: string) => Promise<TestItem[]>;
export declare const processFile: (filePath: string) => Promise<RunnerSuite[]>;
declare const main: () => Promise<void>;
export { discoveredFiles };
export default main;

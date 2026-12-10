import type { TestSuites } from '../../types.js';
/**
 * Test-file import concurrency for the collection walk.
 *
 * Derived from the container-aware CPU count (see lib/system) instead of the
 * old hardcoded 50: 50 concurrent dynamic imports on a 1-CPU container meant
 * every item waited behind ~49 siblings for its turn, which is exactly what
 * blew the per-file discovery budget and silently dropped test files.
 */
export declare const getConcurrencyLimit: () => number;
/**
 * Reset visitedDirs between test runs to prevent stale symlink cycle detection
 */
export declare const resetVisitedDirs: () => void;
type ProgressCallback = (count: number) => void;
type ReadResult = {
    tests: TestSuites;
    fileCount: number;
};
export type LoadError = {
    file: string;
    error: Error;
};
export declare const resetCollectionErrors: () => void;
export declare const getCollectionErrors: () => LoadError[];
/**
 * Import a single explicitly selected test file (via --filter) using the same
 * keying/defines logic as the directory walk
 */
export declare const readSingleTestFile: (absFilePath: string, onProgress?: ProgressCallback) => Promise<ReadResult>;
/**
 * Collect the whole suite, reporting the files that failed to load.
 *
 * The returned `errors` list is what lets unit.ts fail the run instead of
 * quietly testing a fraction of the suite (see MAGIC_TEST_ALLOW_PARTIAL).
 */
export interface CollectResult extends ReadResult {
    errors: LoadError[];
}
export declare const collectRecursive: (dir?: string, onProgress?: ProgressCallback) => Promise<CollectResult>;
export declare const readRecursive: (dir?: string, onProgress?: ProgressCallback) => Promise<TestSuites>;
/**
 * Collect tests from explicit --filter paths (files and/or dirs under
 * test/). Directory roots recurse like a normal walk (including the
 * index.js/ts shortcut); file roots import that single file.
 */
export declare const readTestPaths: (filePaths: string[], onProgress?: ProgressCallback) => Promise<CollectResult>;
export {};

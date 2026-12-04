import type { TestSuites } from '../../types.js'
/**
 * Reset visitedDirs between test runs to prevent stale symlink cycle detection
 */
export declare const resetVisitedDirs: () => void
type ProgressCallback = (count: number) => void
type ReadResult = {
  tests: TestSuites
  fileCount: number
}
/**
 * Import a single explicitly selected test file (via --filter) using the same
 * keying/defines logic as the directory walk
 */
export declare const readSingleTestFile: (
  absFilePath: string,
  onProgress?: ProgressCallback,
) => Promise<ReadResult>
/**
 * Collect tests from explicit --filter paths (files and/or dirs under
 * test/). Directory roots recurse like a normal walk (including the
 * index.js/ts shortcut); file roots import that single file.
 */
export declare const readTestPaths: (
  filePaths: string[],
  onProgress?: ProgressCallback,
) => Promise<ReadResult>
export declare const readRecursive: (
  dir?: string,
  onProgress?: ProgressCallback,
) => Promise<TestSuites>
export {}

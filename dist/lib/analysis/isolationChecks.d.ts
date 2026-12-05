import type { TestCollection, TestObject, WrappedTest } from '../../types.js'
/**
 * Import names declared at the top level of a test file.
 * Tries the given path, then `path + '.js'` (TS sources are served as .js),
 * matching the historical testImportsMutableModuleState resolution.
 * Returns [] when the file cannot be read or has no imports.
 */
export declare const getTestFileImportNames: (testFilePath: string) => Promise<string[]>
export declare const testImportsMutableModuleState: (
  tests: TestCollection | TestObject | WrappedTest[],
  testFilePath: string,
) => Promise<boolean>
export declare const testUsesFixedPorts: (
  tests: TestCollection | TestObject | WrappedTest[],
) => boolean
export declare const testUsesSharedFiles: (
  tests: TestCollection | TestObject | WrappedTest[],
) => boolean
/**
 * All hook-based isolation flags for a suite, computed in ONE walk of the
 * test tree (the individual checks each walked the tree — and each re-read
 * hook sources — per suite level).
 *
 * Flags mirror the public single-purpose checks exactly:
 * - needsIsolation:  before/after/beforeEach/afterEach is a function
 * - modifiesGlobals: before/after/fn/beforeAll/afterAll source touches globals
 * - usesFixedPorts:  beforeAll/afterAll/before/after use fixed ports
 * - usesSharedFiles: beforeAll/afterAll/before/fn/after reference the same
 *                    file twice
 * - usesModuleMutation: before/after mutate state imported by the test file
 *   (only when `importNames` is non-empty — same as testImportsMutableModuleState)
 *
 * analyzeSuite uses this instead of the five separate passes; the public
 * functions stay as they are (they are unit-tested directly).
 */
export interface TestHookAnalysis {
  needsIsolation: boolean
  modifiesGlobals: boolean
  usesFixedPorts: boolean
  usesSharedFiles: boolean
  usesModuleMutation: boolean
}
export declare const analyzeTestHooks: (
  tests: TestCollection | TestObject | WrappedTest[],
  importNames?: string[],
) => TestHookAnalysis

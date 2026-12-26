import type { TestCollection, TestObject, WrappedTest } from '../../types.js'

import is from '@magic/types'

import { functionModifiesGlobals } from '../globalCheck.js'
import {
  getImportNames,
  mutatesImportedState,
  getPortPatterns,
  getFilePaths,
} from './codeParser.js'
import { walkTests } from './testWalker.js'

interface FsModule {
  readFile?: (path: string, encoding?: string) => Promise<string | undefined>
  stat?: (path: string) => Promise<{ mtimeMs: number }>
}

/**
 * Memo of test-file import extraction, keyed by the file actually read and
 * versioned by its mtime. Nested object suites re-analyze the SAME test file
 * at every level (runSuite passes the package-level path down); without this
 * memo each level re-reads and re-parses the file. A deleted/modified file
 * invalidates the entry (stat is one cheap syscall against a full
 * read+oxc-parse). Bounded: a full memo is cleared, worst case one extra
 * read for recently seen files.
 */
const IMPORT_MEMO_CAP = 512
const importNameMemo = new Map<string, { mtime: number; names: string[] }>()

const loadImportNames = async (fs: FsModule, filePath: string): Promise<string[] | null> => {
  let mtime = 0
  try {
    mtime = fs.stat ? (await fs.stat(filePath)).mtimeMs : 0
  } catch {
    return null
  }
  const memo = importNameMemo.get(filePath)
  if (memo && memo.mtime === mtime) {
    return memo.names
  }
  let content: string | undefined
  try {
    content = fs.readFile ? await fs.readFile(filePath, 'utf-8') : undefined
  } catch {
    return null
  }
  if (!content) {
    return null
  }
  const names = getImportNames(content)
  if (importNameMemo.size >= IMPORT_MEMO_CAP) {
    importNameMemo.clear()
  }
  importNameMemo.set(filePath, { mtime, names })
  return names
}

/**
 * Import names declared at the top level of a test file.
 * Tries the given path, then `path + '.js'` (TS sources are served as .js),
 * matching the historical testImportsMutableModuleState resolution.
 * Returns [] when the file cannot be read or has no imports.
 */
export const getTestFileImportNames = async (testFilePath: string): Promise<string[]> => {
  let fsModule
  try {
    fsModule = await import('@magic/fs')
  } catch {
    return []
  }

  // @magic/fs exposes readFile on its DEFAULT export, not the module
  // namespace — reading it off the namespace silently yields undefined and
  // kills the whole analysis (it returns false for every file).
  const fs = (fsModule as { default: FsModule }).default
  if (!fs.readFile) {
    return []
  }

  let names = await loadImportNames(fs, testFilePath)
  if (names === null && !testFilePath.endsWith('.js') && !testFilePath.endsWith('.mjs')) {
    names = await loadImportNames(fs, testFilePath + '.js')
  }
  return names ?? []
}

export const testImportsMutableModuleState = async (
  tests: TestCollection | TestObject | WrappedTest[],
  testFilePath: string,
): Promise<boolean> => {
  const importNames = await getTestFileImportNames(testFilePath)
  if (!importNames.length) {
    return false
  }

  return walkTests(tests, test => {
    if (test.before && mutatesImportedState(test.before.toString(), importNames)) {
      return true
    }
    if (test.after && mutatesImportedState(test.after.toString(), importNames)) {
      return true
    }
    return false
  })
}

const hasFixedPort = (hook: unknown): boolean => {
  if (!hook) {
    return false
  }
  const ports = getPortPatterns(hook.toString())
  return ports.some(p => p !== '.listen(0')
}

export const testUsesFixedPorts = (tests: TestCollection | TestObject | WrappedTest[]): boolean => {
  return walkTests(tests, test => {
    return (
      hasFixedPort(test.beforeAll) ||
      hasFixedPort(test.afterAll) ||
      hasFixedPort(test.before) ||
      hasFixedPort(test.after)
    )
  })
}

export const testUsesSharedFiles = (
  tests: TestCollection | TestObject | WrappedTest[],
): boolean => {
  const seenFiles = new Set<string>()

  return walkTests(tests, test => {
    // Check all hook types
    for (const hook of [test.beforeAll, test.afterAll, test.before, test.fn, test.after]) {
      if (hook) {
        const files = getFilePaths(hook.toString())
        for (const file of files) {
          if (seenFiles.has(file)) {
            return true // duplicate = shared
          }
          seenFiles.add(file)
        }
      }
    }
    return false
  })
}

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

export const analyzeTestHooks = (
  tests: TestCollection | TestObject | WrappedTest[],
  importNames: string[] = [],
): TestHookAnalysis => {
  const result: TestHookAnalysis = {
    needsIsolation: false,
    modifiesGlobals: false,
    usesFixedPorts: false,
    usesSharedFiles: false,
    usesModuleMutation: false,
  }
  const seenFiles = new Set<string>()
  const done = () =>
    result.needsIsolation &&
    result.modifiesGlobals &&
    result.usesFixedPorts &&
    result.usesSharedFiles &&
    result.usesModuleMutation

  walkTests(tests, test => {
    if (
      !result.needsIsolation &&
      (is.fn(test.before) ||
        is.fn(test.after) ||
        is.fn(test.beforeEach) ||
        is.fn(test.afterEach) ||
        // __isolate must count here too: testNeedsIsolation (per-test) honors
        // it, but without this the suite-level analysis missed it and an
        // array suite whose only isolation signal is __isolate never reached
        // runIsolatedArray — its tests ran main-thread with snapshot/restore,
        // racing sibling suites (freezeRaf vs requestAnimationFrame).
        (Object.hasOwn(test, '__isolate') && test.__isolate === true))
    ) {
      result.needsIsolation = true
    }
    if (
      !result.modifiesGlobals &&
      (functionModifiesGlobals(test.before) ||
        functionModifiesGlobals(test.after) ||
        functionModifiesGlobals(test.fn) ||
        functionModifiesGlobals(test.beforeAll) ||
        functionModifiesGlobals(test.afterAll))
    ) {
      result.modifiesGlobals = true
    }
    if (
      !result.usesFixedPorts &&
      (hasFixedPort(test.beforeAll) ||
        hasFixedPort(test.afterAll) ||
        hasFixedPort(test.before) ||
        hasFixedPort(test.after))
    ) {
      result.usesFixedPorts = true
    }
    if (!result.usesSharedFiles) {
      for (const hook of [test.beforeAll, test.afterAll, test.before, test.fn, test.after]) {
        if (!hook) {
          continue
        }
        for (const file of getFilePaths(hook.toString())) {
          if (seenFiles.has(file)) {
            result.usesSharedFiles = true
            break
          }
          seenFiles.add(file)
        }
        if (result.usesSharedFiles) {
          break
        }
      }
    }
    if (importNames.length > 0 && !result.usesModuleMutation) {
      if (
        (test.before && mutatesImportedState(test.before.toString(), importNames)) ||
        (test.after && mutatesImportedState(test.after.toString(), importNames))
      ) {
        result.usesModuleMutation = true
      }
    }
    return done()
  })

  return result
}

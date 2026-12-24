import type {
  Suite,
  WrappedTest,
  Snapshot,
  TestResult,
  SuiteInput,
  TestObject,
  Test,
  TestCollection,
} from '../types.js'

import path from 'node:path'
import { pathToFileURL } from 'node:url'

import error from '@magic/error'
import log from '@magic/log'
import is from '@magic/types'

import { beginTimerScope } from '../lib/dom/globals.js'
import { env } from '../lib/env.js'
import {
  getFNS,
  ERRORS,
  getTestFileImportNames,
  analyzeTestHooks,
  warnLazySuite,
} from '../lib/index.js'
import { runCapturedHook } from '../lib/outputCapture.js'
import { Store } from '../lib/store.js'
import { isolation } from './isolation.js'
import {
  handleSuiteHooks,
  suiteHasBeforeAllOrAfterAll,
  runIsolatedArray,
  runSequentialHooked,
  runParallelArray,
  isSuite,
} from './lib/index.js'
import { runTest } from './test.js'

/**
 * Type guard to check if an Error has a string `code` property.
 */
const hasErrorCode = (err: Error & { code?: string }): err is Error & { code: string } =>
  is.string(err.code)

const defaultSuite = {
  pass: 0,
  fail: 0,
  all: 0,
  name: '',
  parent: '',
  pkg: '',
  tests: [],
}

/**
 * Check whether a beforeAll hook references globals (globalThis/global).
 */
const beforeAllModifiesGlobal = (fn: unknown): boolean =>
  is.function(fn) && /globalThis|^global\b/.test(fn.toString())

/**
 * Isolation decision for a suite, computed once and shared by all execution paths.
 */
type SuiteAnalysis = {
  needsIsolation: boolean
  hasBeforeAll: boolean
  useWorkers: boolean
  suiteSnapshot?: Snapshot
}

/**
 * Single source of truth for suite isolation decisions.
 * Used for both array and object suites so behavior stays consistent.
 *
 * Uses workers ONLY for tests that modify globals OR imported module state
 * OR use fixed ports/files. Each worker has its own globalThis and fresh
 * module imports, providing better isolation. Tests with hooks but no
 * global modification run in the main thread for better performance.
 *
 * All hook-based flags come from ONE walk of the test tree
 * (analyzeTestHooks); the test-file import list is memoized per file
 * (getTestFileImportNames), so nested suite levels don't re-read/re-parse
 * the same file.
 */
const analyzeSuite = async (
  tests: TestCollection,
  testFilePath: string,
): Promise<SuiteAnalysis> => {
  const importNames = testFilePath ? await getTestFileImportNames(testFilePath) : []
  const hooks = analyzeTestHooks(tests, importNames)
  const needsIsolation = hooks.needsIsolation
  const hasBeforeAll = suiteHasBeforeAllOrAfterAll(tests)

  let useWorkers = false
  let suiteSnapshot: Snapshot | undefined
  if (
    hooks.modifiesGlobals ||
    hooks.usesModuleMutation ||
    hooks.usesFixedPorts ||
    hooks.usesSharedFiles
  ) {
    useWorkers = true
    if (is.objectNative(tests) && !is.array(tests) && beforeAllModifiesGlobal(tests.beforeAll)) {
      const snapshot = isolation.buildSnapshot()
      // The snapshot crosses a postMessage boundary (workerData); if it is
      // not structured-cloneable, drop it — the worker runs without the
      // pre-beforeAll state rather than dying on construction.
      try {
        structuredClone(snapshot)
        suiteSnapshot = snapshot
      } catch {
        suiteSnapshot = undefined
      }
    }
  }

  return { needsIsolation, hasBeforeAll, useWorkers, suiteSnapshot }
}

/**
 * Count pass/fail across a suite's results, recursing into nested suites.
 */
const countTestResults = (items: (TestResult | Suite)[]): { pass: number; fail: number } => {
  let pass = 0
  let fail = 0
  for (const item of items) {
    if (!is.objectNative(item)) {
      continue
    }
    if (isSuite(item)) {
      const sub = countTestResults(item.tests)
      pass += sub.pass
      fail += sub.fail
    } else if (item.pass) {
      pass++
    } else {
      fail++
    }
  }
  return { pass, fail }
}

/**
 * Run an array of tests. Thin dispatcher that picks one execution strategy:
 *
 * - isolated (workers) when the suite modifies globals / module state / ports / files
 * - sequential with hooks when the suite has beforeEach/afterEach
 * - plain parallel otherwise
 */
const runTestArray = async (
  tests: Test[],
  analysis: SuiteAnalysis,
  name: string,
  parent: string,
  pkg: string,
  store: Store,
  rawResults: TestResult[] = [],
  testFileUrl: string,
  suiteObj?: TestObject,
): Promise<(TestResult | Suite)[]> => {
  const { needsIsolation, useWorkers, hasBeforeAll, suiteSnapshot } = analysis

  if (needsIsolation && useWorkers) {
    return runIsolatedArray({
      tests,
      name,
      parent,
      pkg,
      store,
      rawResults,
      testFileUrl,
      suiteObj,
      suiteSnapshot,
      hasBeforeAll,
    })
  }

  if (needsIsolation && (suiteObj?.beforeEach || suiteObj?.afterEach)) {
    return runSequentialHooked({ tests, name, parent, pkg, store, rawResults, suiteObj })
  }

  return runParallelArray({ tests, name, parent, pkg, store, rawResults })
}

/**
 * Run object-based tests
 */
const runTestObject = async (
  testsObj: TestObject,
  analysis: SuiteAnalysis,
  name: string,
  parent: string,
  pkg: string,
  store: Store,
  rawResults: TestResult[] = [],
  testFileUrl: string,
): Promise<(TestResult | Suite)[]> => {
  if (is.function(testsObj.fn)) {
    const fns = getFNS()
    if (!fns.includes(name)) {
      return []
    }

    const test: WrappedTest = { ...testsObj, name, parent, pkg }
    const result = await runTest(test, store, rawResults)
    return result ? [result] : []
  }

  // Check if this is a test object with a tests array (e.g., { beforeAll, tests: [...] })
  // Note: handleSuiteHooks is called in runSuite, not here, to avoid double execution
  if (is.arr(testsObj.tests)) {
    // Worker/snapshot decisions come from analyzeSuite (computed in runSuite)
    const results = await runTestArray(
      testsObj.tests,
      analysis,
      name,
      parent,
      pkg,
      store,
      rawResults,
      testFileUrl,
      testsObj,
    )

    // Note: afterAllCleanup and afterAll hooks are handled in runSuite.executeSuite
    // to ensure single execution point

    return results
  }

  const entries = Object.entries(testsObj).filter(
    ([key]) => key !== 'beforeAll' && key !== 'afterAll' && key !== 'fn' && key !== 'tests',
  )

  const promises = entries.map(([suiteName, nestedTests]) =>
    runSuite({
      parent: name,
      name: suiteName,
      key: `${name}.${suiteName}`,
      tests: nestedTests as TestCollection,
      pkg,
      store,
      rawResults,
    }),
  )
  const resolved = await Promise.all(promises)
  return resolved.filter(r => !!r)
}

/**
 * Run a suite of tests (recursively).
 */
export const runSuite = async (props: SuiteInput): Promise<Suite | undefined> => {
  // Suite-level timer scope: timers scheduled by beforeAll/afterAll (and any
  // that outlive the per-test scopes) are cleared when the suite is done, not
  // at process exit. Per-test scopes (runTest) nest inside via ALS.
  const timerScope = beginTimerScope()
  try {
    return await timerScope.run(() => runSuiteCore(props))
  } finally {
    timerScope.end()
  }
}

const runSuiteCore = async (props: SuiteInput): Promise<Suite | undefined> => {
  const store = props.store ?? new Store()
  const rawResults = props.rawResults ?? []

  const suite: Suite = {
    ...defaultSuite,
    name: props.name || '',
    parent: props.parent || '',
    pkg: props.pkg || '',
    key: props.key,
    tests: [],
  }

  const { parent = '', name = '', pkg = '' } = suite
  const { tests } = props

  // A function-valued suite is never expanded (generate at the top level of
  // the module instead): warn, naming it, and run nothing — instead of
  // reporting a silent 0-test suite. props.key carries the file path for
  // nested suites ('/file.ts.suiteName'), name is the file key at top level.
  if (warnLazySuite(tests, props.key || name)) {
    return
  }

  let results: (TestResult | Suite)[] = []

  try {
    if (is.empty(tests)) {
      if (name && (name.includes('index.mjs') || name.includes('index.js'))) {
        return
      }

      let suiteName = suite.name
      if (suite.parent !== suite.name) {
        suiteName = `${suite.parent}/${suite.name}`
      }

      throw error(`Error running Suite: ${suiteName} is not exporting tests.`, ERRORS.E_EMPTY_SUITE)
    }

    const suiteKey = `${pkg}.${parent}.${name}`

    // Compute test file URL for potential worker usage
    const testFileUrl = pathToFileURL(path.join(process.cwd(), 'test', pkg)).href
    const testFilePath = testFileUrl ? new URL(testFileUrl).pathname : ''

    // Single source of truth for isolation decisions (array and object suites alike)
    const analysis = await analyzeSuite(tests, testFilePath)

    const executeSuite = async () => {
      // --failed-only: beforeAll/afterAll output is dropped on success,
      // flushed if the hook throws
      const { afterAllCleanup } = await runCapturedHook(
        () => handleSuiteHooks(tests),
        `${name} beforeAll`,
      )

      if (is.array(tests)) {
        results = await runTestArray(
          tests,
          analysis,
          name,
          parent,
          pkg,
          store,
          rawResults,
          testFileUrl,
        )
      } else if (is.objectNative(tests)) {
        results = await runTestObject(
          tests as TestObject,
          analysis,
          name,
          parent,
          pkg,
          store,
          rawResults,
          testFileUrl,
        )
      }

      if (!is.undefined(results)) {
        suite.tests = results
        const counts = countTestResults(results)
        suite.pass = counts.pass
        suite.fail = counts.fail
        suite.all = counts.pass + counts.fail
      }

      // Run cleanup from beforeAll's returned function FIRST
      if (is.function(afterAllCleanup)) {
        const cleanupResult = afterAllCleanup()
        // If the cleanup returns a Promise, await it; otherwise continue synchronously
        if (cleanupResult && is.promise(cleanupResult)) {
          await runCapturedHook(() => cleanupResult, `${name} beforeAll cleanup`)
        }
      }

      // Then run afterAll hook
      const afterAll = is.objectNative(tests) ? tests.afterAll : undefined
      if (is.function(afterAll)) {
        await runCapturedHook(() => afterAll(), `${name} afterAll`)
      }

      return suite
    }

    // Object suites: route through the isolated (snapshot/restore) path when
    // the suite needs it for structural reasons (needsIsolation) OR because
    // it touches process globals / module state / ports / files (useWorkers).
    // Without the second condition, an object suite whose only global contact
    // is a beforeAll hook (e.g. `beforeAll: initGlobals`) runs on the main
    // thread with no snapshot, leaking its mutations into later suites.
    if (analysis.needsIsolation || analysis.useWorkers) {
      await isolation.executeSuiteIsolated(suiteKey, executeSuite)
    } else {
      await executeSuite()
    }

    const startTime = store?.get('startTime')
    if (startTime) {
      suite.duration = log.timeTaken(startTime, { log: false })
    } else {
      suite.duration = ''
    }

    return suite
  } catch (e: unknown) {
    if (is.error(e) && hasErrorCode(e) && e.code === ERRORS.E_EMPTY_SUITE) {
      // --failed-only (quiet): an empty suite produces no test results, so
      // this line would be the ONLY trace - but fixture test files export
      // empty suites on purpose (e.g. nestedObjectExport), making it
      // pass-side noise. Verbose mode keeps it.
      if (!env.isFailedOnly() || env.isVerbose()) {
        log.error(e.code, e.message)
      }
    } else {
      log.error(ERRORS.E_RUN_SUITE_UNKNOWN!, { suite: name, error: e })
    }
  }

  return
}

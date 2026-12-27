import type { BrowserRunOutcome } from './run/browser/runner.js'
import type {
  TestSuites,
  TestCollection,
  CleanupFunction,
  TestResult,
  TestResults,
} from './types.js'
import type { Suite } from './types.js'

import log from '@magic/log'
import is from '@magic/types'

import { clearCache as clearPersistentCache } from './lib/caches/persistentCache.js'
import { isFn } from './lib/guards.js'
import { BEFORE_ALL_KEYS, AFTER_ALL_KEYS } from './lib/hookFiles.js'
import { stats, createStore, ERRORS, Store } from './lib/index.js'
import { warmComponentCompiles } from './lib/svelte/compile/warmComponentCompiles.js'
import { printTraceSummary, isTraceEnabled } from './lib/trace/timing.js'
import { partitionCollection } from './run/browser/partition.js'
import { runBrowserFilesInWorker } from './run/browser/workerRunner.js'
import { isolation } from './run/isolation.js'
import { printWorkerTraceSummary } from './run/lib/isolation/trace.js'
import { drainIsolationWorkers } from './run/lib/isolation/worker.js'
import { runSuite } from './run/suite.js'

/**
 * Incrementally merge one suite's raw results into the store's results map.
 * The map is mutated in place (store.set keeps the same reference), so
 * printing one suite never re-aggregates the results of earlier suites —
 * total cost is O(total tests) per run instead of O(suites × tests).
 */
const mergeResults = (newResults: TestResult[], store: Store): void => {
  if (newResults.length === 0) {
    return
  }

  const results: TestResults = store.get('results') ?? {}
  const bump = (key: string, pass: boolean): void => {
    const entry = (results[key] ??= { all: 0, pass: 0 })
    entry.all++
    if (pass) {
      entry.pass++
    }
  }

  for (const r of newResults) {
    if (!r || !r.key) {
      continue
    }

    // Test-level entry
    bump(r.key, !!r.pass)

    // Parent-level (suite)
    if (r.parent && r.parent !== r.key) {
      bump(r.parent, !!r.pass)
    }

    // Package-level
    if (r.pkg && r.pkg !== r.parent && r.pkg !== r.key) {
      bump(r.pkg, !!r.pass)
    }

    // Package root
    bump('__PACKAGE_ROOT__', !!r.pass)
  }

  store.set({ results })
}

/**
 * @typedef {Record<string, unknown>} TestSuitesRecord
 */

/** @type {boolean} */
export let aborted = false

/**
 * Abort the current test run and clean up temp directories
 */
export const abort = async () => {
  aborted = true
  // Reclaim active workers so a stuck run (Ctrl-C, library consumers) does
  // not leave worker threads alive past the abort call (B4).
  try {
    await isolation.terminateAllWorkers()
  } catch {
    // best effort — termination must never mask the abort itself
  }
  // Persistent cache saves on each write, no need for explicit save on abort
}

/**
 * Reset abort flag
 */
export const resetAbort = () => {
  aborted = false
}

type RunOptions = {
  shards?: number
  shardId?: number
  workers?: number
  clearCache?: boolean
  globalStartTime?: [number, number]
}

/**
 * Outcome of a completed test run.
 */
export type RunResult = {
  /** true if any test failed */
  failed: boolean
}

/**
 * FNV-1a hash function for sharding
 * @param {string} testPath
 * @param {number} totalShards
 * @returns {number}
 */
export const getShardForTest = (testPath: string, totalShards: number): number => {
  let hash = 2166136261
  for (let i = 0; i < testPath.length; i++) {
    hash ^= testPath.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % totalShards
}

/**
 * @typedef {Object} RunOptions
 * @property {number} [shards] - Number of shards to split tests into
 * @property {number} [shardId] - Which shard to run (0-indexed)
 */

/**
 * Run all test suites
 * @param {TestSuites | (() => TestSuites)} tests - Test suites object or function that returns one
 * @param {RunOptions} [options] - Run options including sharding
 * @returns {Promise<RunResult | Error | void>} - Run result, an error if no tests were found, or void if aborted
 */
export const run = async (
  tests: TestSuites | (() => TestSuites),
  options: RunOptions = {},
): Promise<RunResult | Error | void> => {
  const { shards = 1, shardId = 0, workers, clearCache, globalStartTime } = options

  // Clear persistent cache if requested
  if (clearCache) {
    await clearPersistentCache()
  }

  // NOTE: sharding is passed as options below; it must not be exported as
  // environment (the CLI layer consumes its own IPC copy in getShardConfig)
  // or child processes spawned by tests would inherit a sharded view.

  if (!is.undefined(workers)) {
    process.env.MAGIC_TEST_WORKERS = String(workers)
  }

  resetAbort()

  const store = createStore()
  // Use globalStartTime if provided (from unit.ts), otherwise create new one
  const startTime = globalStartTime || log.hrtime()
  store.set({ startTime, globalStartTime })

  let testsObj: TestSuites = is.function(tests) ? tests() : tests

  if (!is.object(testsObj)) {
    log.error(ERRORS.E_NO_TESTS!, { received: testsObj })
    return new Error(ERRORS.E_NO_TESTS!)
  }

  // Define all beforeAll/afterAll file variants in execution order
  // (canonical list lives in lib/hookFiles.ts)
  const beforeAllFiles = [...BEFORE_ALL_KEYS]

  const afterAllFiles = [...AFTER_ALL_KEYS]

  // Collect beforeAll functions and their cleanup handlers
  const beforeAllCleanup: CleanupFunction[] = []
  for (const file of beforeAllFiles) {
    // Dynamic hook-file key: the value is only known to be a function by the
    // isFn check below (TestSuites' index signature types it as a collection).
    const beforeAll: unknown = testsObj[file]
    if (isFn(beforeAll)) {
      const cleanup = await beforeAll(testsObj)
      if (isFn(cleanup)) {
        beforeAllCleanup.push(cleanup)
      }
    }
    delete testsObj[file]
  }

  // Collect afterAll functions (to run after tests)
  const afterAllFns: (() => unknown)[] = []
  for (const file of afterAllFiles) {
    const afterAll: unknown = testsObj[file]
    if (isFn(afterAll)) {
      afterAllFns.push(() => afterAll(testsObj))
    }
    delete testsObj[file]
  }

  // Filter tests by shard if sharding is enabled
  if (shards > 1) {
    const filtered: TestSuites = {}
    for (const [key, value] of Object.entries(testsObj)) {
      const shard = getShardForTest(key, shards)
      if (shard === shardId) {
        filtered[key] = value as TestCollection
      }
    }
    testsObj = filtered
  }

  // After removing hook files, all remaining entries should be processed as test suites.
  // convertSuite will handle arrays, functions, and objects (including plain test objects).
  const testEntries: [string, unknown][] = Object.entries(testsObj)

  // Browser/node split (opt-in per test/suite via `browser: true`).
  //
  // CONTAINMENT: an entry without a single browser leaf goes through the exact
  // current path with the ORIGINAL collection value — the partition output is
  // only used when the entry actually has browser leaves, so a suite with no
  // `browser: true` anywhere behaves bit-identically to before this feature.
  // Browser leaves are removed from the collection handed to runSuite, so they
  // can never reach the node worker/isolation dispatch either.
  const browserKeys: string[] = []
  const runEntries: [string, unknown][] = []
  for (const [name, testsValue] of testEntries) {
    let partition
    try {
      partition = partitionCollection(testsValue as TestCollection)
    } catch {
      partition = undefined
    }
    if (!partition || !partition.hasBrowser) {
      runEntries.push([name, testsValue])
      continue
    }
    browserKeys.push(name)
    const nodeTests = partition.nodeTests
    // An all-browser suite leaves nothing for node — skip runSuite entirely
    // (an empty collection would raise E_EMPTY_SUITE).
    if (!(is.array(nodeTests) && nodeTests.length === 0)) {
      runEntries.push([name, nodeTests])
    }
  }

  // Browser phase: STARTED NOW, concurrently with the node suites below, in
  // a dedicated worker thread (browserWorker.ts). The worker keeps the CDP
  // driver's pristine-global swap away from the node suites' happy-dom
  // installs (and vice versa), and the two phases share no other state -
  // only the browser phase's RESULTS, merged here afterwards. Merging +
  // printing still happen after the node suites settle, so the output order
  // stays deterministic (node first, browser second).
  let browserPromise: Promise<BrowserRunOutcome> | null = null
  if (browserKeys.length > 0) {
    // runBrowserFilesInWorker never rejects by contract (worker deaths come
    // back as outcome.error); the catch is a guard against an unexpected
    // throw becoming an unhandled rejection while nobody awaits the promise
    // yet (node suites run in the meantime).
    browserPromise = runBrowserFilesInWorker(browserKeys).catch(e => ({
      suites: [],
      results: [],
      skipped: false,
      error: is.error(e) ? e.message : String(e),
    }))
  }

  // Pre-compile Svelte components referenced by the tests so the one-time
  // compile cost (including the full dependency graph) is paid here, outside
  // any per-test timeout. No-op when no components are referenced.
  await warmComponentCompiles(testsObj)

  // Run suites and print each as it completes (output as soon as a suite finishes)
  const suites: (Suite | undefined)[] = await Promise.all(
    runEntries.map(async ([name, testsValue]) => {
      if (aborted) {
        return
      }
      // Per-suite results array: its completion callback merges only its own
      // results (see mergeResults), never the whole run's.
      const suiteResults: TestResult[] = []
      const suite = await runSuite({
        pkg: name,
        parent: name,
        name,
        tests: testsValue as TestCollection,
        store,
        rawResults: suiteResults,
      })
      if (suite) {
        // Merge this suite's results and print its output immediately
        mergeResults(suiteResults, store)
        const results: TestResults = store.get('results') || {}
        stats.printSuite(suite, results)
      }
      return suite
    }),
  )

  // Filter out undefined (aborted) results
  const validSuites = suites.filter(s => !is.undef(s))

  if (aborted) {
    // The browser phase may still be in flight (it started with the node
    // suites): await it so its browser gets closed, then leave without
    // merging anything.
    if (browserPromise) {
      await browserPromise
    }
    log.warn('Test run was aborted')
    return
  }

  // Browser phase: every file with `browser: true` leaves ran in a real
  // (headless Chromium-family) browser CONCURRENTLY with the node suites
  // above; merge its results into the same store/summary as the node results
  // now, so output order stays deterministic (node first, browser second).
  let browserFailed = false
  if (browserPromise) {
    const outcome = await browserPromise

    if (outcome.error) {
      log.error(ERRORS.E_BROWSER!, outcome.error)
      browserFailed = true
    }

    if (!outcome.skipped) {
      mergeResults(outcome.results, store)
      const results: TestResults = store.get('results') || {}
      for (const suite of outcome.suites) {
        stats.printSuite(suite, results)
      }
      validSuites.push(...outcome.suites)
    }
  }

  // Run all afterAll files
  for (const afterAll of afterAllFns) {
    await afterAll()
  }

  // Run all beforeAll cleanup handlers (no arguments)
  for (const cleanup of beforeAllCleanup) {
    await cleanup()
  }

  // Persistent cache saves on each write, no need for explicit save here

  // Compute overall pass/fail from suites (browser failures fold in here)
  const allPassed = validSuites.every(s => s && s.fail === 0) && !browserFailed

  // Print final overall summary
  const totalAll = validSuites.reduce((sum, s) => sum + (s?.all || 0), 0)
  const totalPass = validSuites.reduce((sum, s) => sum + (s?.pass || 0), 0)
  const duration = log.timeTaken(startTime, { log: false })
  const totalDuration = log.timeTaken(store.get('globalStartTime') || startTime, { log: false })
  const percentage = totalAll > 0 ? ((totalPass / totalAll) * 100).toFixed(2) : '0'

  const logMsg = `Ran ${totalAll} tests in ${duration}. Passed ${totalPass}/${totalAll} ${percentage}%`
  if (totalDuration && totalDuration !== duration) {
    log(`\n${logMsg}`)
    log(`Total time (including discovery): ${totalDuration}\n`)
  } else {
    log(`${logMsg}\n`)
  }

  // Slow-test report (-s/--slow/--timing): the runner is the ONLY caller —
  // info() is not on the runner's path, so the report used to never print.
  stats.printSlowTests(validSuites, totalAll)

  // Print compile trace summary if enabled
  if (isTraceEnabled()) {
    printTraceSummary()
  }

  // Wait for in-flight worker terminations to actually complete: a settled
  // round-trip's worker thread keeps its ref'd handle (and the process
  // alive) until it exits, and a natural CLI exit must not race that.
  await drainIsolationWorkers()

  // Worker-execution trace (MAGIC_TEST_WORKER_TRACE=1): the summary goes
  // out AFTER the drain so every round-trip has settled into the counters.
  printWorkerTraceSummary()

  // The library must not terminate the process — the CLI (bin/unit.ts)
  // decides the exit code from this result.
  return { failed: !allPassed }
}

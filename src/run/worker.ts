import type { OutputCaptureSession } from '../lib/outputCapture.js'
import type { TestResult } from '../types.js'

// FIRST import: timestamps worker bootstrap for the trace (see workerBoot.ts).
import './workerBoot.js'

import { parentPort, workerData } from 'node:worker_threads'

import is from '@magic/types'

import { beginTimerScope } from '../lib/dom/globals.js'
import { beginOutputCapture, endOutputCapture, runCaptured } from '../lib/outputCapture.js'
import { restoreFromSnapshot } from './isolation.js'
import { createFailResult } from './lib/index.js'
import { runSingleTestFromFileInWorker, importFileInWorker, makeSafeClone } from './lib/index.js'
import { postWorkerPhases, workerTracePhase } from './lib/isolation/trace.js'
import { prewarmWorkerModules } from './lib/prewarmWorkerModules.js'
import '../bin/lib/registerLoader.js'

type SuiteSetup = {
  tests: unknown
  afterAllCleanup?: () => void | Promise<void>
}

const setupSuite = async (suiteSnapshot?: unknown): Promise<SuiteSetup> => {
  const t0 = performance.now()
  if (suiteSnapshot && is.object(suiteSnapshot) && 'props' in suiteSnapshot) {
    restoreFromSnapshot(suiteSnapshot as import('../types.ts').Snapshot)
  }
  const tests = await importFileInWorker(workerData.testFileUrl)
  workerTracePhase('setup', performance.now() - t0)

  let afterAllCleanup: (() => void | Promise<void>) | undefined
  if (is.objectNative(tests) && is.function(tests.beforeAll)) {
    const t1 = performance.now()
    const result = await tests.beforeAll()
    workerTracePhase('beforeAll', performance.now() - t1)
    if (is.function(result)) {
      afterAllCleanup = result
    }
  }

  return { tests, afterAllCleanup }
}

const runWithHooks = async <T>(tests: unknown, fn: () => Promise<T>): Promise<T> => {
  let started = false
  try {
    if (is.objectNative(tests) && is.function(tests.beforeEach)) {
      await tests.beforeEach()
    }
    started = true
    const result = await fn()
    if (is.objectNative(tests) && is.function(tests.afterEach)) {
      await tests.afterEach()
    }
    return result
  } catch (e) {
    // Only run afterEach when the test actually started (beforeEach succeeded).
    // Swallow afterEach errors so they don't mask the original error.
    if (started && is.objectNative(tests) && is.function(tests.afterEach)) {
      try {
        await tests.afterEach()
      } catch {
        // don't mask the original error
      }
    }
    throw e
  }
}

const cleanupSuite = async (
  tests: unknown,
  afterAllCleanup?: () => void | Promise<void>,
): Promise<void> => {
  if (afterAllCleanup) {
    await afterAllCleanup()
  }
  if (is.objectNative(tests) && is.function(tests.afterAll)) {
    await tests.afterAll()
  }
}

const makeErrorResult = (testName: string, error: unknown): TestResult =>
  createFailResult(
    {
      name: testName,
      parent: workerData.testParent || '',
      pkg: workerData.testPkg,
    },
    error,
  )

/**
 * Reduce every payload field that may carry non-cloneable values (functions
 * in result/expect/expString, hook errors) before postMessage; a single
 * unclonable value would throw DataCloneError and kill the worker mid-batch.
 */
const safeResult = (r: TestResult): TestResult =>
  ({
    ...r,
    result: makeSafeClone(r.result),
    expect: makeSafeClone(r.expect),
    expString: makeSafeClone(r.expString),
    afterCleanupError:
      r.afterCleanupError !== undefined ? makeSafeClone(r.afterCleanupError) : undefined,
    afterError: r.afterError !== undefined ? makeSafeClone(r.afterError) : undefined,
  }) as TestResult

/* --failed-only: capture everything this worker writes (test logs, library
 * noise) in ONE session and hand it to the parent ONLY when the batch
 * contained a failing test - a passing batch's output is dropped, keeping
 * the run silent. beginOutputCapture() returns null outside quiet mode. */
let captureSession: OutputCaptureSession | null = beginOutputCapture()

const takeCapturedOutput = (): string => {
  if (!captureSession) {
    return ''
  }
  const session = captureSession
  captureSession = null
  endOutputCapture(session)
  return session.buffer.join('')
}

/**
 * Post the batch/single result, attaching captured output when this worker
 * ran in failed-only quiet mode AND the batch had a failure. The parent
 * (lib/isolation/worker.ts) prints the attached output; otherwise it is
 * dropped with the passing batch.
 */
const postResults = (payload: TestResult | TestResult[]): void => {
  if (!parentPort) {
    return
  }
  // Phase report FIRST (same port = FIFO): the parent correlates it with
  // this worker and waits for the result message that follows.
  const port = parentPort
  postWorkerPhases(message => port.postMessage(message))
  const list = Array.isArray(payload) ? payload : [payload]
  const hasFailure = list.some(r => !r || !r.pass)
  const output = takeCapturedOutput()
  if (output && hasFailure) {
    parentPort.postMessage({ __mtCapturedOutput: output, results: payload })
    return
  }
  parentPort.postMessage(payload)
}

const main = async () => {
  const batchMode = workerData.batchMode === true

  // Bootstrap = thread start → main(): the module-graph evaluation (lib/index,
  // registerLoader, …) plus thread startup — the part of a round-trip the
  // in-worker phases below cannot see.
  const bootMs = (globalThis as Record<string, unknown>).__mtWorkerBootMs as number | undefined
  workerTracePhase('bootstrap', bootMs !== undefined ? performance.now() - bootMs : 0)

  // Worker-lifetime (suite) scope: beforeAll/afterAll timers die with the
  // worker's suite; per-test scopes (below) die per test. The worker is
  // terminated right after, so this is also the in-worker guarantee that no
  // test's timers leak into the next batch item or outlive the suite.
  const suiteScope = beginTimerScope()
  try {
    await runCaptured(captureSession, () =>
      suiteScope.run(() => (batchMode ? runBatchMode() : runSingleMode())),
    )
  } finally {
    suiteScope.end()
    // the batch is posted inside the run; end the scope so the streams are
    // restored before the worker winds down (no-op when already taken)
    endOutputCapture(captureSession)
    captureSession = null
  }
}

const runSingleMode = async () => {
  const { testIndex, testPkg, testParent, testName, suiteSnapshot } = workerData

  try {
    const { tests, afterAllCleanup } = await setupSuite(suiteSnapshot)

    let result: TestResult | undefined
    const testScope = beginTimerScope()
    const tRun = performance.now()
    try {
      result = await testScope.run(() =>
        runWithHooks(tests, () =>
          runSingleTestFromFileInWorker(tests, testIndex, testPkg, testParent, testName),
        ),
      )
    } finally {
      testScope.end()
      workerTracePhase('run', performance.now() - tRun)
      const tCleanup = performance.now()
      await cleanupSuite(tests, afterAllCleanup)
      workerTracePhase('cleanup', performance.now() - tCleanup)
    }

    postResults(safeResult(result))
  } catch (e) {
    postResults(safeResult(makeErrorResult(testName, e)))
  }
}

const runBatchMode = async () => {
  const { testIndices, testPkg, testParent, testNames, suiteSnapshot } = workerData

  try {
    const { tests, afterAllCleanup } = await setupSuite(suiteSnapshot)

    // Move the one-time worker cost (component graph import/compile) out of
    // the first test's timeout budget: in a shared worker the first test
    // would otherwise carry it, and under load that is what flakes.
    const tPrewarm = performance.now()
    await prewarmWorkerModules(tests)
    workerTracePhase('prewarm', performance.now() - tPrewarm)

    const results: TestResult[] = []
    const tRun = performance.now()
    try {
      for (let i = 0; i < testIndices.length; i++) {
        const testIndex = testIndices[i]
        const testName = testNames[i]

        // Per-test scope: a batched test's timers never survive into the
        // next test in the same worker (same globalThis).
        const testScope = beginTimerScope()
        let result: TestResult
        try {
          result = await testScope.run(() =>
            runWithHooks(tests, () =>
              runSingleTestFromFileInWorker(tests, testIndex, testPkg, testParent, testName),
            ),
          )
        } finally {
          testScope.end()
        }
        results.push(safeResult(result))
      }
    } finally {
      workerTracePhase('run', performance.now() - tRun)
      const tCleanup = performance.now()
      await cleanupSuite(tests, afterAllCleanup)
      workerTracePhase('cleanup', performance.now() - tCleanup)
    }

    postResults(results)
  } catch (e) {
    const results: TestResult[] = testNames.map((name: string) =>
      safeResult(makeErrorResult(name, e)),
    )
    postResults(results)
  }
}

main()

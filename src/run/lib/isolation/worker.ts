/* ---------------------------------------------------------------------------
 * Worker-thread execution for isolated tests.
 *
 * Spawns a worker (src/run/worker.ts) to run one test or a batch of tests in
 * a fresh V8 context. Active workers are tracked via the provided Set so the
 * owning Isolation instance can terminate them all on shutdown.
 * -------------------------------------------------------------------------- */

import type { Snapshot, TestResult } from '../../../types.js'

import { Worker } from 'node:worker_threads'

import { rawStdoutWrite } from '../../../lib/outputCapture.js'
import {
  mergeSpawnToBoot,
  recordWorkerPhases,
  takeWorkerPhases,
  traceWorkerOp,
  traceWorkerSpawn,
  traceWorkerTermination,
} from './trace.js'

/**
 * Terminations in flight: a settled round-trip calls worker.terminate(), but
 * the thread keeps running (and its ref'd handle keeps the main process
 * alive) until it actually exits. Track every terminate() promise so the end
 * of a run can wait for them — otherwise a slow teardown (large-heap GC,
 * loaded machine) delays process exit from milliseconds to minutes.
 */
const pendingWorkerExits = new Set<Promise<void>>()

const trackTermination = (worker: Worker): void => {
  traceWorkerTermination()
  // `const` works: the .finally closure only runs after the assignment has
  // completed, so the TDZ is never hit.
  const pending: Promise<void> = worker
    .terminate()
    .then(() => undefined)
    .catch(() => undefined) // already-exited / killed workers reject; ignore
    .finally(() => {
      pendingWorkerExits.delete(pending)
    })
  pendingWorkerExits.add(pending)
}

/**
 * Wait up to timeoutMs for all in-flight worker terminations to complete.
 * Resolves true when everything drained, false on timeout (the caller
 * decides — the CLI hard-exits, a library consumer can wait longer).
 * The timeout timer is unref'd: it never keeps the process alive on its own.
 */
export const drainIsolationWorkers = (timeoutMs = 15_000): Promise<boolean> =>
  new Promise(resolve => {
    let settled = false
    const finish = (drained: boolean): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      resolve(drained)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    timer.unref()
    void (async () => {
      while (!settled && pendingWorkerExits.size > 0) {
        await Promise.all([...pendingWorkerExits])
      }
      if (!settled) {
        finish(pendingWorkerExits.size === 0)
      }
    })()
  })

/** Default round-trip backstop: a worker that never posts a result. */
export const DEFAULT_WORKER_TIMEOUT_MS = 120_000

/**
 * Resolve the round-trip backstop for ONE call: an explicit `timeoutMs`
 * beats `MAGIC_TEST_WORKER_TIMEOUT_MS`, which beats the default.
 *
 * The per-call argument exists because the env var is process-global: a test
 * that lowers it to exercise the timeout used to hand its 800 ms budget to
 * every other suite spawning workers at the same moment, which failed
 * unrelated isolated tests with "Worker round-trip timed out". Pass the
 * budget instead of mutating the environment.
 */
export const resolveWorkerTimeoutMs = (timeoutMs?: number): number => {
  if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    return Math.floor(timeoutMs)
  }
  const fromEnv = parseInt(process.env.MAGIC_TEST_WORKER_TIMEOUT_MS || '', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  return DEFAULT_WORKER_TIMEOUT_MS
}

/**
 * Unwrap a failed-only worker envelope (see src/run/worker.ts): the worker
 * attaches its captured console/stdout output ONLY when the batch had a
 * failing test. Print it here (raw write, bypassing any active main-thread
 * capture session) and resolve with the bare results.
 */
const unwrapCapturedOutput = (message: unknown, label: string): unknown => {
  if (
    message &&
    typeof message === 'object' &&
    '__mtCapturedOutput' in message &&
    'results' in (message as Record<string, unknown>)
  ) {
    const envelope = message as { __mtCapturedOutput: string; results: unknown }
    rawStdoutWrite(`\n[captured output of failing tests: ${label}]\n${envelope.__mtCapturedOutput}`)
    return envelope.results
  }
  return message
}

/**
 * Create a worker promise with shared error/signal handling.
 */
const createWorkerPromise = <T>(
  worker: Worker,
  transform: (result: unknown) => T,
  activeWorkers: Set<Worker>,
  timeoutMs?: number,
  /** suite/file label for failed-only captured-output headers */
  outputLabel = '',
): Promise<T> => {
  const WORKER_TIMEOUT_MS = resolveWorkerTimeoutMs(timeoutMs)

  return new Promise((resolve, reject) => {
    activeWorkers.add(worker)

    let settled = false
    let timeout: ReturnType<typeof setTimeout> | undefined

    const cleanup = () => {
      activeWorkers.delete(worker)
      if (timeout) {
        clearTimeout(timeout)
        timeout = undefined
      }
    }

    // Backstop for workers that are stuck but alive (e.g. a hung remote
    // fetch): the per-test withTimeout runs inside the worker and cannot
    // rescue a stalled worker, so bound the whole round-trip here.
    timeout = setTimeout(() => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      trackTermination(worker)
      reject(new Error(`Worker round-trip timed out after ${WORKER_TIMEOUT_MS} ms`))
    }, WORKER_TIMEOUT_MS)

    worker.on('message', result => {
      if (settled) {
        return
      }
      // Phase report (posted BEFORE the result, same port = FIFO): record it
      // against this worker for the round-trip trace, then wait for the
      // actual result message.
      if (
        result &&
        typeof result === 'object' &&
        '__mtWorkerPhases' in result &&
        !('results' in result) &&
        !('__mtCapturedOutput' in result)
      ) {
        const envelope = result as {
          __mtWorkerPhases?: Record<string, number>
          __mtBootAt?: number | null
        }
        recordWorkerPhases(
          worker,
          envelope.__mtWorkerPhases,
          typeof envelope.__mtBootAt === 'number' ? envelope.__mtBootAt : undefined,
        )
        return
      }
      settled = true
      cleanup()
      trackTermination(worker)
      resolve(transform(unwrapCapturedOutput(result, outputLabel)))
    })

    worker.on('error', err => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      trackTermination(worker)
      reject(err)
    })

    // Treat exit without a prior result message as a failure in ALL modes
    // (batch workers previously ignored every exit code; single-mode workers
    // only rejected non-zero exits) — a worker death must never leave the
    // promise pending forever.
    worker.on('exit', code => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      reject(new Error(`Worker exited with code ${code} without posting a result`))
    })
  })
}

/**
 * Create the worker. The `new Worker` constructor structured-clones
 * workerData: if the suite snapshot carries a non-cloneable value the
 * constructor throws DataCloneError — fall back to running the test
 * without the pre-beforeAll state restore rather than failing the batch.
 */
const spawnWorker = (data: Record<string, unknown>): Worker => {
  traceWorkerSpawn()
  const url = new URL('../../worker.js', import.meta.url)
  try {
    return new Worker(url, { workerData: data })
  } catch (e) {
    if ((e as Error).name === 'DataCloneError' && 'suiteSnapshot' in data) {
      const { suiteSnapshot: _dropped, ...rest } = data
      return new Worker(url, { workerData: rest })
    }
    throw e
  }
}

/**
 * Classify a settled round-trip error for the trace: the backstop timeout
 * is its own outcome (a worker that never posted), everything else is an
 * error (worker death, DataCloneError, rejection).
 */
const classifyWorkerOpError = (error: unknown): 'error' | 'timeout' => {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('timed out') ? 'timeout' : 'error'
}

/**
 * Run a single test in a worker thread for true isolation.
 */
export const executeInWorker = (
  options: {
    testFileUrl: string
    testIndex: number
    testPkg: string
    testParent: string
    testName: string
    suiteSnapshot?: Snapshot
    /** round-trip backstop for this call (see resolveWorkerTimeoutMs) */
    timeoutMs?: number
  },
  activeWorkers: Set<Worker>,
): Promise<TestResult> => {
  const started = performance.now()
  const worker = spawnWorker({
    testFileUrl: options.testFileUrl,
    testIndex: options.testIndex,
    testPkg: options.testPkg,
    testParent: options.testParent,
    testName: options.testName,
    suiteSnapshot: options.suiteSnapshot,
  })

  return createWorkerPromise(
    worker,
    r => r as TestResult,
    activeWorkers,
    options.timeoutMs,
    options.testPkg,
  ).then(
    result => {
      traceWorkerOp({
        kind: 'single',
        ms: performance.now() - started,
        tests: 1,
        outcome: 'ok',
        phases: mergeSpawnToBoot(takeWorkerPhases(worker), started),
      })
      return result
    },
    error => {
      traceWorkerOp({
        kind: 'single',
        ms: performance.now() - started,
        tests: 1,
        outcome: classifyWorkerOpError(error),
        phases: mergeSpawnToBoot(takeWorkerPhases(worker), started),
      })
      throw error
    },
  )
}

/**
 * Run multiple tests in a single worker for better performance.
 */
export const executeBatchInWorker = (
  options: {
    testFileUrl: string
    testIndices: number[]
    testPkg: string
    testParent: string
    testNames: string[]
    suiteSnapshot?: Snapshot
    /** round-trip backstop for this call (see resolveWorkerTimeoutMs) */
    timeoutMs?: number
  },
  activeWorkers: Set<Worker>,
): Promise<TestResult[]> => {
  const started = performance.now()
  const worker = spawnWorker({
    testFileUrl: options.testFileUrl,
    testIndices: options.testIndices,
    testPkg: options.testPkg,
    testParent: options.testParent,
    testNames: options.testNames,
    suiteSnapshot: options.suiteSnapshot,
    batchMode: true,
  })

  return createWorkerPromise(
    worker,
    r => r as TestResult[],
    activeWorkers,
    options.timeoutMs,
    options.testPkg,
  ).then(
    result => {
      traceWorkerOp({
        kind: 'batch',
        ms: performance.now() - started,
        tests: options.testIndices.length,
        outcome: 'ok',
        phases: mergeSpawnToBoot(takeWorkerPhases(worker), started),
      })
      return result
    },
    error => {
      traceWorkerOp({
        kind: 'batch',
        ms: performance.now() - started,
        tests: options.testIndices.length,
        outcome: classifyWorkerOpError(error),
        phases: mergeSpawnToBoot(takeWorkerPhases(worker), started),
      })
      throw error
    },
  )
}

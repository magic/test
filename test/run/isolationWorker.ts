import type { Worker } from 'node:worker_threads'
import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
// The isolation worker spawns `new Worker(new URL('../../worker.js', import.meta.url))`,
// which only resolves in the built dist tree (src/run/worker.js does not exist
// as a plain .js file). Exercise the dist build - that's what production uses.
import {
  DEFAULT_WORKER_TIMEOUT_MS,
  drainIsolationWorkers,
  executeBatchInWorker,
  executeInWorker,
  resolveWorkerTimeoutMs,
} from '../../dist/run/lib/isolation/worker.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtureUrl = pathToFileURL(path.join(here, '.fixtures', 'workerFixture.ts')).href
const hangingUrl = pathToFileURL(path.join(here, '.fixtures', 'hangingTest.ts')).href
const missingUrl = pathToFileURL(path.join(here, '.fixtures', 'does-not-exist.ts')).href

const active = new Set<Worker>()

/**
 * Worker *teardown* is wall-clock work the test cannot speed up: terminating
 * a thread that is mid-import takes as long as the machine allows. Budgets
 * here scale with load exactly like test/workerDeath.ts does, so the assertion
 * stays tight on an idle machine instead of failing on a saturated one.
 */
const busyScale = (): number => ((os.loadavg()[0] ?? 0) > os.availableParallelism() / 2 ? 12 : 1)

/** Drain budget: generous, because a slow exit is not a failed drain. */
const DRAIN_MS = 5_000

export default [
  {
    fn: async () => {
      const result = await executeInWorker(
        {
          testFileUrl: fixtureUrl,
          testIndex: 0,
          testPkg: 'worker-fixture',
          testParent: '/workerFixture.ts',
          testName: 'worker fixture test one',
        },
        active,
      )
      return { pass: result.pass, name: result.name }
    },
    expect: has.properties({ pass: true, name: 'worker fixture test one' }),
    info: 'executeInWorker runs a single test in a fresh worker and passes',
  },
  {
    fn: async () => {
      const result = await executeInWorker(
        {
          testFileUrl: fixtureUrl,
          testIndex: 1,
          testPkg: 'worker-fixture',
          testParent: '/workerFixture.ts',
          testName: 'worker fixture test two',
        },
        active,
      )
      return { pass: result.pass, resultValue: result.result }
    },
    expect: has.properties({ pass: true, resultValue: 42 }),
    info: 'executeInWorker returns the evaluated result value',
  },
  {
    fn: async () => {
      const results = await executeBatchInWorker(
        {
          testFileUrl: fixtureUrl,
          testIndices: [0, 1],
          testPkg: 'worker-fixture',
          testParent: '/workerFixture.ts',
          testNames: ['worker fixture test one', 'worker fixture test two'],
        },
        active,
      )
      return { count: results.length, passes: results.map(r => r.pass) }
    },
    expect: (v: { count: number; passes: boolean[] }) => v.count === 2 && v.passes.every(Boolean),
    info: 'executeBatchInWorker runs multiple tests in one worker',
  },
  {
    fn: async () => {
      // A missing test file must produce a failed result (worker catches the
      // import error and posts it) - not a crash or a hang.
      const result = await executeInWorker(
        {
          testFileUrl: missingUrl,
          testIndex: 0,
          testPkg: 'worker-fixture',
          testParent: '/missing.ts',
          testName: 'missing file test',
        },
        active,
      )
      return { pass: result.pass, hasError: 'error' in result && result.error !== undefined }
    },
    expect: has.properties({ pass: false, hasError: true }),
    info: 'executeInWorker reports a failed result for a missing test file',
  },
  {
    fn: async () => {
      // A worker that hangs (stuck test, live thread) must be rescued by the
      // round-trip timeout instead of leaving the promise pending forever.
      //
      // The budget is passed per call: MAGIC_TEST_WORKER_TIMEOUT_MS is
      // process-global, so lowering it here used to hand an 800 ms budget to
      // every other suite spawning workers at the same moment — which failed
      // unrelated isolated tests with "Worker round-trip timed out".
      let timedOut = false
      let message = ''
      try {
        await executeInWorker(
          {
            testFileUrl: hangingUrl,
            testIndex: 0,
            testPkg: 'worker-fixture',
            testParent: '/hangingTest.ts',
            testName: 'hangs forever',
            timeoutMs: 800,
          },
          active,
        )
      } catch (e) {
        timedOut = true
        message = e instanceof Error ? e.message : String(e)
      }
      // The terminated worker's exit must drain so the process can exit.
      const drained = await drainIsolationWorkers(DRAIN_MS * busyScale())
      return {
        timedOut,
        timedOutMessage: /round-trip timed out after 800 ms/.test(message),
        drained,
      }
    },
    expect: (v: { timedOut: boolean; timedOutMessage: boolean; drained: boolean }) =>
      v.timedOut && v.timedOutMessage && v.drained,
    info: 'round-trip timeout terminates a hung worker and drainIsolationWorkers waits for it',
  },
  {
    fn: () => {
      // Budget precedence: explicit argument > env var > default.
      //
      // This is the ONE place that still touches the env var, and it is safe:
      // the body is fully synchronous (no await), so no other suite running in
      // this process can observe the intermediate value. The old version set
      // '800' across an `await executeInWorker(...)` — that window is what
      // failed unrelated isolated tests.
      const saved = process.env.MAGIC_TEST_WORKER_TIMEOUT_MS
      try {
        delete process.env.MAGIC_TEST_WORKER_TIMEOUT_MS
        const noEnv = resolveWorkerTimeoutMs()
        // nonsense budgets fall back to the default, not to NaN
        const invalidNoEnv = [
          resolveWorkerTimeoutMs(0),
          resolveWorkerTimeoutMs(-5),
          resolveWorkerTimeoutMs(Number.NaN),
        ]
        process.env.MAGIC_TEST_WORKER_TIMEOUT_MS = '4321'
        const fromEnv = resolveWorkerTimeoutMs()
        return {
          noEnv,
          fromEnv,
          explicitWins: resolveWorkerTimeoutMs(800),
          invalidNoEnv,
          invalidWithEnv: [resolveWorkerTimeoutMs(0), resolveWorkerTimeoutMs(Number.NaN)],
        }
      } finally {
        if (saved === undefined) {
          delete process.env.MAGIC_TEST_WORKER_TIMEOUT_MS
        } else {
          process.env.MAGIC_TEST_WORKER_TIMEOUT_MS = saved
        }
      }
    },
    expect: (v: {
      noEnv: number
      fromEnv: number
      explicitWins: number
      invalidNoEnv: number[]
      invalidWithEnv: number[]
    }) =>
      has.properties({
        noEnv: DEFAULT_WORKER_TIMEOUT_MS,
        fromEnv: 4321,
        explicitWins: 800,
        invalidNoEnv: is.deep.equal([
          DEFAULT_WORKER_TIMEOUT_MS,
          DEFAULT_WORKER_TIMEOUT_MS,
          DEFAULT_WORKER_TIMEOUT_MS,
        ]),
        invalidWithEnv: is.deep.equal([4321, 4321]),
      })(v),
    info: 'resolveWorkerTimeoutMs prefers the explicit budget, then the env var, then the default',
  },
  {
    fn: async () => {
      // With nothing pending the drain resolves true immediately
      return await drainIsolationWorkers(DRAIN_MS * busyScale())
    },
    expect: true,
    info: 'drainIsolationWorkers resolves true when no terminations are pending',
  },
] satisfies Test[]

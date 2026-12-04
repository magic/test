import type { Worker } from 'node:worker_threads'
import type { TestCase, TestResult } from '#src/types.js'

import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { has } from '#lib/has.js'
// The isolation worker spawns `new Worker(new URL('../../worker.js', import.meta.url))`,
// which only resolves in the built dist tree (src/run/worker.js does not exist
// as a plain .js file). Exercise the dist build - that's what production uses.
import {
  drainIsolationWorkers,
  executeBatchInWorker,
  executeInWorker,
} from '../../dist/run/lib/isolation/worker.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtureUrl = pathToFileURL(path.join(here, '.fixtures', 'workerFixture.ts')).href
const hangingUrl = pathToFileURL(path.join(here, '.fixtures', 'hangingTest.ts')).href
const missingUrl = pathToFileURL(path.join(here, '.fixtures', 'does-not-exist.ts')).href

const active = new Set<Worker>()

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
      const origTimeout = process.env.MAGIC_TEST_WORKER_TIMEOUT_MS
      process.env.MAGIC_TEST_WORKER_TIMEOUT_MS = '800'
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
          },
          active,
        )
      } catch (e) {
        timedOut = true
        message = e instanceof Error ? e.message : String(e)
      } finally {
        if (origTimeout === undefined) {
          delete process.env.MAGIC_TEST_WORKER_TIMEOUT_MS
        } else {
          process.env.MAGIC_TEST_WORKER_TIMEOUT_MS = origTimeout
        }
      }
      // The terminated worker's exit must drain so the process can exit.
      const drained = await drainIsolationWorkers(5000)
      return { timedOut, timedOutMessage: /round-trip timed out/.test(message), drained }
    },
    expect: (v: { timedOut: boolean; timedOutMessage: boolean; drained: boolean }) =>
      v.timedOut && v.timedOutMessage && v.drained,
    info: 'round-trip timeout terminates a hung worker and drainIsolationWorkers waits for it',
  },
  {
    fn: async () => {
      // With nothing pending the drain resolves true immediately
      return await drainIsolationWorkers(5000)
    },
    expect: true,
    info: 'drainIsolationWorkers resolves true when no terminations are pending',
  },
] satisfies TestCase[]

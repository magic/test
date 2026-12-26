import type { BrowserTestResult } from '#src/run/browser/runtime/index.js'

import { runPage } from '#src/run/browser/runtime/index.js'
import { browserOnly } from '#src/run/browser/filter.js'

const FILE = '/fake/file.ts'

const globals = () =>
  globalThis as unknown as {
    __MAGIC_TEST_RESULTS__?: BrowserTestResult[]
    __MAGIC_TEST_DONE__?: boolean
    __MAGIC_TEST_ERROR__?: string
  }

const clearGlobals = (): void => {
  const g = globals()
  delete g.__MAGIC_TEST_RESULTS__
  delete g.__MAGIC_TEST_DONE__
  delete g.__MAGIC_TEST_ERROR__
}

/**
 * runPage publishes to shared globalThis globals — and the tests in this file
 * run in PARALLEL (plain array strategy). Serialize every runPage call behind
 * a promise chain so two tests can't clobber each other's results.
 */
let queue: Promise<unknown> = Promise.resolve()

const run = (collection: unknown): Promise<BrowserTestResult[]> => {
  const next = queue.then(async () => {
    clearGlobals()
    await runPage(collection, { pkg: FILE, parent: FILE, timeout: 5000 })
    const g = globals()
    if (g.__MAGIC_TEST_ERROR__) {
      throw new Error(g.__MAGIC_TEST_ERROR__)
    }
    return g.__MAGIC_TEST_RESULTS__ ?? []
  })
  queue = next.catch(() => undefined)
  return next
}

export default [
  {
    fn: async () => {
      const results = await run([
        { name: 'a', fn: () => 1, expect: 1 },
        { name: 'b', fn: () => 2, expect: 3 },
      ])
      return (
        results.length === 2 &&
        results[0]!.pass === true &&
        results[0]!.key === FILE &&
        results[0]!.pkg === FILE &&
        results[0]!.parent === FILE &&
        results[0]!.name === FILE &&
        results[1]!.pass === false &&
        typeof results[0]!.duration === 'number'
      )
    },
    expect: true,
    info: 'array leaves: node-shaped results, key/pkg/parent = file key (wrapTest semantics)',
  },
  {
    fn: async () => {
      const results = await run({
        beforeAll: () => {
          ;(globalThis as Record<string, unknown>).hookOrder = ['beforeAll']
        },
        tests: [{ fn: () => true, expect: true }],
        afterAll: () => {
          ;(
            (globalThis as Record<string, unknown>).hookOrder as string[]
          ).push('afterAll')
        },
      })
      const order = (globalThis as Record<string, unknown>).hookOrder as string[]
      delete (globalThis as Record<string, unknown>).hookOrder
      return results.length === 1 && results[0]!.pass === true && order.join(',') === 'beforeAll,afterAll'
    },
    expect: true,
    info: 'suite object: beforeAll/afterAll run around the tests',
  },
  {
    fn: async () => {
      const order: string[] = []
      const results = await run({
        beforeEach: () => {
          order.push('beforeEach')
        },
        afterEach: () => {
          order.push('afterEach')
        },
        tests: [{ fn: () => true, expect: true }, { fn: () => true, expect: true }],
      })
      return (
        results.length === 2 &&
        order.join(',') === 'beforeEach,afterEach,beforeEach,afterEach'
      )
    },
    expect: true,
    info: 'suite beforeEach/afterEach run around EVERY test',
  },
  {
    fn: async () => {
      const results = await run([
        {
          fn: () => 42,
          expect: 42,
          runs: 3,
        },
      ])
      const r = results[0]!
      return r.pass === true && Array.isArray(r.result) && r.result.join(',') === '42,42,42'
    },
    expect: true,
    info: 'runs: N iterations, result is the array of results',
  },
  {
    fn: async () => {
      const results = await run([
        {
          fn: async () => await new Promise(resolve => setTimeout(resolve, 2_000)),
          expect: true,
          timeout: 50,
        },
      ])
      return results.length === 1 && results[0]!.pass === false
    },
    expect: true,
    info: 'per-test timeout fails the test instead of hanging',
  },
  {
    fn: async () => {
      const results = await run([{ fn: () => 1, expect: 1, component: 'Some.svelte' }])
      const r = results[0]!
      return (
        r.pass === false &&
        String(r.result).includes('Svelte component tests are not supported in browser mode')
      )
    },
    expect: true,
    info: 'component: explicit browser-mode error, not a silent pass',
  },
  {
    fn: async () => {
      const cleaned: string[] = []
      const results = await run([
        {
          fn: () => 1,
          expect: 1,
          before: () => {
            cleaned.push('before')
            return () => {
              cleaned.push('cleanup')
            }
          },
          after: () => {
            cleaned.push('after')
          },
        },
      ])
      return (
        results[0]!.pass === true &&
        cleaned.join(',') === 'before,after,cleanup'
      )
    },
    expect: true,
    info: 'per-test before (with cleanup) / after: node ordering',
  },
  {
    fn: async () => {
      // named nested suites: object without fn/tests, suite-like keys recurse
      const results = await run({
        mySuite: [{ fn: () => 'x', expect: 'x' }],
      })
      return (
        results.length === 1 &&
        results[0]!.pass === true &&
        results[0]!.key === `${FILE}/mySuite`
      )
    },
    expect: true,
    info: 'named nested suite: key = fileKey/suiteName (getTestKey mirror)',
  },
  {
    fn: async () => {
      // browserOnly keeps browser leaves only; the runtime runs what it gets
      const collection = [
        { fn: () => 'node', expect: 'node' },
        { fn: () => 'browser', expect: 'browser', browser: true },
      ]
      const filtered = browserOnly(collection) as BrowserTestResult[]
      const results = await run(filtered)
      return results.length === 1 && String(results[0]!.result) === 'browser'
    },
    expect: true,
    info: 'browserOnly filter + runtime: only the browser leaf runs',
  },
  {
    fn: async () => {
      // a throwing before hook is logged, not fatal: the test still runs
      const results = await run([
        {
          fn: () => 1,
          expect: 1,
          before: () => {
            throw new Error('hook boom')
          },
        },
      ])
      return results.length === 1 && results[0]!.pass === true
    },
    expect: true,
    info: 'throwing before hook: logged, test still runs (node semantics)',
  },
]
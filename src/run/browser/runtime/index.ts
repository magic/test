/**
 * Browser runtime — executes the browser-filtered test collection inside a real
 * browser and publishes results to `globalThis` (`window.__MAGIC_TEST_*`) for
 * the CDP driver to poll.
 *
 * Browser-safe: no `node:` imports, no framework imports. The runner page wires
 * this up:
 *
 *   import { runPage } from '/runtime.js'
 *   import testCollection from '/test.js'
 *   import { browserOnly } from '/filter.js'
 *   runPage(browserOnly(testCollection))
 *
 * Thin-slice scope: walk the (already `browserOnly`-filtered) collection, run
 * each leaf's `fn`, compare against `expect`/`is` (predicate function, or JSON
 * deep-equal), and collect one result per leaf. Suite hooks (`beforeAll` /
 * `afterAll`), `runs`, and per-test `timeout` are handled in the full
 * implementation; the trivial slice test needs none of them.
 */

export interface BrowserTestResult {
  key: string
  name: string
  pass: boolean
  msg: string
  result: unknown
  expect: unknown
  error?: string
}

interface BrowserGlobals {
  __MAGIC_TEST_RESULTS__?: BrowserTestResult[]
  __MAGIC_TEST_DONE__?: boolean
  __MAGIC_TEST_ERROR__?: string
}

const globals = (): BrowserGlobals => globalThis as unknown as BrowserGlobals

const compare = (res: unknown, expect: unknown): boolean => {
  if (typeof expect === 'function') {
    return Boolean((expect as (r: unknown) => unknown)(res))
  }
  try {
    return JSON.stringify(res) === JSON.stringify(expect)
  } catch {
    return res === expect
  }
}

const runLeaf = async (
  test: Record<string, unknown>,
  results: BrowserTestResult[],
): Promise<void> => {
  const fn = test.fn as () => unknown
  const expect = test.expect ?? test.is
  const name = typeof test.name === 'string' ? test.name : ''
  const key = typeof test.key === 'string' ? test.key : name
  let result: unknown
  let pass = false
  let error: string | undefined
  try {
    result = await fn()
    pass = compare(result, expect)
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }
  const entry: BrowserTestResult = {
    key,
    name: name || key,
    pass,
    msg: name || key,
    result,
    expect,
  }
  if (error !== undefined) {
    entry.error = error
  }
  results.push(entry)
}

const walk = async (node: unknown, results: BrowserTestResult[]): Promise<void> => {
  if (Array.isArray(node)) {
    for (const item of node) {
      await walk(item, results)
    }
    return
  }
  if (typeof node !== 'object' || node === null) {
    return
  }
  const obj = node as Record<string, unknown>
  if (typeof obj.fn === 'function') {
    await runLeaf(obj, results)
    return
  }
  if (obj.tests !== undefined) {
    await walk(obj.tests, results)
  }
}

/**
 * Run a (browser-filtered) collection and publish results.
 *
 * Sets `__MAGIC_TEST_DONE__ = true` exactly once, even on error (via
 * `__MAGIC_TEST_ERROR__`), so the driver never waits on a dead page.
 */
export const runPage = async (collection: unknown): Promise<void> => {
  const g = globals()
  const results: BrowserTestResult[] = []
  try {
    await walk(collection, results)
  } catch (e) {
    g.__MAGIC_TEST_ERROR__ = e instanceof Error ? e.message : String(e)
  }
  g.__MAGIC_TEST_RESULTS__ = results
  g.__MAGIC_TEST_DONE__ = true
}

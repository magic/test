/**
 * Browser runtime — executes the browser-filtered test collection inside a
 * real browser and publishes results to `globalThis`
 * (`__MAGIC_TEST_RESULTS__` / `__MAGIC_TEST_RESULTS_JSON__` /
 * `__MAGIC_TEST_DONE__` / `__MAGIC_TEST_ERROR__`) for the CDP driver to poll.
 *
 * Browser-safe: no `node:` imports. The only imports are the pure,
 * browser-servable helpers shared with the node runner, so comparison and
 * key/msg semantics CANNOT diverge between the two paths:
 *
 *   - `evaluateTestResult` — predicate / array-of-predicates / deep-equal
 *   - `cleanFunctionString` — builds `msg`
 *   - `getTestKey` — builds `key`
 *
 * The runner page wires this up (see server.ts `fileRunnerHtml`):
 *
 *   import { runPage } from '<runtime>'
 *   import testCollection from '<entry>'
 *   import { browserOnly } from '<filter>'
 *   runPage(browserOnly(testCollection), { pkg, parent, timeout })
 *
 * The walk mirrors the node runner (run/suite.ts + run/test.ts +
 * run/lib/runTestCore.ts + run/lib/wrapTest.ts):
 *
 *   - array                 -> items are leaves (`fn`) or nested suites
 *   - object with `fn`      -> a single leaf
 *   - object with `tests`   -> a suite (hooks + children), same ctx
 *   - object without those  -> named nested suites (suite-like non-meta keys)
 *
 * Supported semantics: suite `beforeAll` (returned cleanup runs after the
 * suite) / `afterAll`, suite `beforeEach`/`afterEach` (sequential around each
 * test), per-test `before` (receives the test, may return a cleanup) /
 * `after`, `runs`, per-test `timeout` (falls back to the context default).
 * Hook errors are logged and do NOT flip pass/fail — mirroring node, where a
 * throwing `before` is logged (E_TEST_BEFORE) and the test still runs.
 *
 * NOT supported (by design):
 *   - `component` — Svelte component tests are node-only; a browser leaf with
 *     `component` fails with an explicit error.
 *   - `__isolate` — isolation is a node-worker concern; browser tests already
 *     run in a real browser. Warns once and runs.
 */

import type { TestResult } from '../../../types.js'

import is from '@magic/types'

import { cleanFunctionString } from '../../../lib/cleanFunctionString.js'
import { getTestKey } from '../../../lib/getTestKey.js'
import { isArr, isFn, isObj } from '../../../lib/guards.js'
import { evaluateTestResult } from '../../lib/evaluateTestResult.js'

/**
 * The node-side `TestResult` shape — the runner JSON-parses these back and
 * types them as `TestResult`, so the two MUST stay identical. Type-only
 * import: erased at transpile time, so the runtime stays browser-safe.
 */
export type BrowserTestResult = TestResult

export interface RunPageOptions {
  /** Test file key (pkg at the top level — mirrors run()'s `pkg: name`). */
  pkg?: string
  /** Top-level parent (mirrors run()'s `parent: name`). */
  parent?: string
  /** Default per-test timeout in ms (test.timeout wins). */
  timeout?: number
}

interface BrowserGlobals {
  __MAGIC_TEST_RESULTS__?: BrowserTestResult[]
  __MAGIC_TEST_RESULTS_JSON__?: string
  __MAGIC_TEST_DONE__?: boolean
  __MAGIC_TEST_ERROR__?: string
}

const globals = (): BrowserGlobals => globalThis as typeof globalThis & BrowserGlobals

// No `Buffer` shim here on purpose: binary/deep comparison is environment-safe
// inside @magic/types (>= 0.1.44) — `is.deep.equal` compares binary data via
// `isArrayBufferView` (ArrayBuffer.isView, no Node global), and `isBuffer`
// guards its own `Buffer` reference. So the shared comparison helpers run in
// the browser without a `Buffer` global. (An earlier runtime shim predated
// that fix; the browserLive typed-array test guards the behavior.)

/** Keys that are suite metadata / structure, never named nested suites. */
const META_KEYS = new Set(['beforeAll', 'afterAll', 'beforeEach', 'afterEach', 'fn', 'tests'])

/** Suite context: pkg/parent/name exactly as the node runner wraps tests. */
interface SuiteCtx {
  pkg: string
  parent: string
  name: string
  /** Default per-test timeout in ms. */
  timeout?: number
}

/** A value worth recursing into as a named nested suite. */
const isSuiteLike = (v: unknown): boolean =>
  isArr(v) || (isObj(v) && ('tests' in v || 'fn' in v))

const errMessage = (e: unknown): string => (is.error(e) ? e.message : String(e))

const withTimeout = async <T>(p: Promise<T>, ms: number | undefined, label: string): Promise<T> => {
  if (!ms || ms <= 0) {
    return await p
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`test timed out after ${ms}ms: ${label}`)), ms)
      }),
    ])
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}

/**
 * JSON-safe serialization of results (functions, cycles, bigints).
 *
 * `ancestors` tracks the CURRENT path (add before recursing, delete after),
 * not everything ever seen — the same object referenced twice (evaluateTestResult
 * sets `exp` and `expString` to the SAME object for value expectations) is not
 * a cycle and must serialize both times.
 */
const toJsonSafe = (value: unknown, ancestors: WeakSet<object> = new WeakSet()): unknown => {
  if (isFn(value)) {
    return cleanFunctionString(value)
  }
  if (typeof value === 'bigint') {
    return String(value)
  }
  if (!isObj(value) && !Array.isArray(value)) {
    return value
  }
  if (ancestors.has(value)) {
    return '[Circular]'
  }
  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map(v => toJsonSafe(v, ancestors))
    }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = toJsonSafe(v, ancestors)
    }
    return out
  } finally {
    ancestors.delete(value)
  }
}

let isolateWarned = false

/** Run one leaf test; mirrors run/test.ts + run/lib/runTestCore.ts. */
const runLeaf = async (
  test: Record<string, unknown>,
  ctx: SuiteCtx,
): Promise<BrowserTestResult> => {
  const fn = test.fn
  const expect = test.expect ?? test.is
  const runs = is.number(test.runs) && test.runs > 0 ? test.runs : 1
  const timeout = is.number(test.timeout) ? test.timeout : ctx.timeout
  const before = test.before
  const after = test.after
  const info = is.str(test.info) ? test.info : undefined

  const { pkg, parent, name } = ctx
  const key = (is.str(test.key) && test.key) || getTestKey(pkg, parent, name)
  const msg = cleanFunctionString(fn)
  const startTime = Date.now()

  const base = {
    msg,
    parent,
    name,
    key,
    pkg,
    info,
  }

  // Svelte component tests are node-only (decision: the browser runtime
  // errors on `component`).
  if (test.component !== undefined) {
    return {
      ...base,
      result: 'Error: Svelte component tests are not supported in browser mode.',
      pass: false,
      expect: undefined,
      expString: undefined,
      duration: Date.now() - startTime,
    }
  }

  if (test.__isolate === true && !isolateWarned) {
    isolateWarned = true
    console.warn(
      '[browser] __isolate is a node-worker concern; the test runs in the browser without worker isolation.',
    )
  }

  let result: unknown
  let exp: unknown
  let expString: unknown

  // before hook (may return a cleanup fn); node runs it once per test and a
  // throwing hook is logged, not fatal — the test still runs.
  let beforeCleanup: (() => unknown) | undefined
  try {
    const cleanup = isFn(before) ? await before(test) : await before
    if (isFn(cleanup)) {
      beforeCleanup = cleanup
    }
  } catch (e) {
    console.error(`[browser] before hook failed (${key}): ${errMessage(e)}`)
  }

  const results: { res: unknown; pass: boolean; exp?: unknown; expString?: unknown }[] = []

  for (let i = 0; i < runs; i++) {
    let res: unknown
    try {
      // executeTest semantics (run/lib/executeTest.ts): a function is CALLED,
      // a promise is awaited, anything else is the value itself.
      const invoke = async (): Promise<unknown> => {
        if (isFn(fn)) {
          return await fn()
        }
        if (is.promise(fn)) {
          return await fn
        }
        return fn
      }
      res = await withTimeout(invoke(), timeout, key)
    } catch (e) {
      console.error(`[browser] test fn failed (${key}): ${errMessage(e)}`)
      results.push({ res, pass: false })
      continue
    }
    try {
      const evalResult = await evaluateTestResult(res, expect)
      results.push({
        res,
        pass: evalResult.pass,
        exp: evalResult.exp,
        expString: evalResult.expString,
      })
      if (!evalResult.pass) {
        // node keeps the LAST failing run's exp/expString (runTestCore)
        result = res
        exp = evalResult.exp
        expString = evalResult.expString
      }
    } catch (e) {
      console.error(`[browser] expectation failed (${key}): ${errMessage(e)}`)
      results.push({ res, pass: false })
    }
  }

  const pass = results.length > 0 && results.every(r => r.pass)
  if (pass && results.length > 0) {
    result = runs > 1 ? results.map(r => r.res) : results[0]!.res
    const last = results[results.length - 1]
    exp = last?.exp
    expString = last?.expString
  }

  // after hook (node: once, after the runs loop; errors logged, not fatal)
  if (isFn(after)) {
    try {
      await after()
    } catch (e) {
      console.error(`[browser] after hook failed (${key}): ${errMessage(e)}`)
    }
  }

  // before cleanup (node: runs after everything else)
  if (isFn(beforeCleanup)) {
    try {
      await beforeCleanup()
    } catch {
      // cleanup errors must not mask the result
    }
  }

  return {
    ...base,
    result,
    pass,
    expect: exp,
    expString,
    duration: Date.now() - startTime,
  }
}

/** Run one array item: a leaf (`fn`), a nested suite, or a nested array. */
const runItem = async (
  item: unknown,
  ctx: SuiteCtx,
): Promise<BrowserTestResult[]> => {
  if (isArr(item)) {
    return runArray(item, ctx)
  }
  if (!isObj(item)) {
    return []
  }
  if ('fn' in item) {
    // wrapTest semantics: the suite name/parent/pkg OVERRIDE the test's own
    // name/parent/pkg (run/lib/wrapTest.ts).
    return [await runLeaf(item, ctx)]
  }
  if (item.tests !== undefined && item.tests !== null) {
    // runTest delegation: runSuite({ pkg, parent: name, name, tests })
    return runSuiteNode(item, { ...ctx, parent: ctx.name })
  }
  console.warn(`[browser] skipping array item without fn/tests: ${cleanFunctionString(item)}`)
  return []
}

/** Run an array of tests; sequential when the suite has beforeEach/afterEach. */
const runArray = async (
  items: unknown[],
  ctx: SuiteCtx,
  suiteObj?: Record<string, unknown>,
): Promise<BrowserTestResult[]> => {
  const beforeEach = suiteObj?.beforeEach
  const afterEach = suiteObj?.afterEach

  if (isFn(beforeEach) || isFn(afterEach)) {
    const out: BrowserTestResult[] = []
    for (const item of items) {
      if (isFn(beforeEach)) {
        try {
          await beforeEach()
        } catch (e) {
          console.error(`[browser] beforeEach failed (${ctx.name}): ${errMessage(e)}`)
        }
      }
      out.push(...(await runItem(item, ctx)))
      if (isFn(afterEach)) {
        try {
          await afterEach()
        } catch (e) {
          console.error(`[browser] afterEach failed (${ctx.name}): ${errMessage(e)}`)
        }
      }
    }
    return out
  }

  const nested = await Promise.all(items.map(item => runItem(item, ctx)))
  return nested.flat()
}

/** Run a suite node (array, suite object, or named-suite object). */
const runSuiteNode = async (node: unknown, ctx: SuiteCtx): Promise<BrowserTestResult[]> => {
  if (isArr(node)) {
    return runArray(node, ctx)
  }

  if (!isObj(node)) {
    return []
  }

  // Leaf
  if ('fn' in node) {
    return [await runLeaf(node, ctx)]
  }

  const { beforeAll, afterAll, tests } = node

  let beforeAllCleanup: (() => unknown) | undefined

  if (isFn(beforeAll)) {
    try {
      const cleanup = await beforeAll()
      if (isFn(cleanup)) {
        beforeAllCleanup = cleanup
      }
    } catch (e) {
      console.error(`[browser] beforeAll failed (${ctx.name}): ${errMessage(e)}`)
    }
  }

  let out: BrowserTestResult[] = []

  if (isArr(tests)) {
    // runTestObject passes the suite object through so its beforeEach /
    // afterEach are visible to the array strategy (run/lib/arrayStrategies.ts).
    out = await runArray(tests, ctx, node)
  } else if (tests !== undefined && tests !== null) {
    out = await runSuiteNode(tests, ctx)
  } else {
    // Named nested suites: suite-like values under non-meta keys. Each nested
    // suite's name is its key; its leaves inherit it (runTestObject).
    const nested = await Promise.all(
      Object.entries(node)
        .filter(([k]) => !META_KEYS.has(k) && k !== 'browser')
        .map(([k, value]): Promise<BrowserTestResult[]> =>
          isSuiteLike(value)
            ? runSuiteNode(value, { ...ctx, parent: ctx.name, name: k })
            : Promise.resolve([]),
        ),
    )
    out = nested.flat()
  }

  if (isFn(beforeAllCleanup)) {
    try {
      await beforeAllCleanup()
    } catch {
      // cleanup errors must not mask results
    }
  }

  if (isFn(afterAll)) {
    try {
      await afterAll()
    } catch (e) {
      console.error(`[browser] afterAll failed (${ctx.name}): ${errMessage(e)}`)
    }
  }

  return out
}

/**
 * Run a (browser-filtered) collection and publish results.
 *
 * Sets `__MAGIC_TEST_DONE__ = true` exactly once, even on error (via
 * `__MAGIC_TEST_ERROR__`), so the driver never waits on a dead page.
 */
export const runPage = async (collection: unknown, options: RunPageOptions = {}): Promise<void> => {
  const g = globals()
  const pkg = options.pkg ?? ''
  const results: BrowserTestResult[] = []
  try {
    const ctx: SuiteCtx = {
      pkg,
      parent: options.parent ?? pkg,
      name: pkg,
      timeout: options.timeout,
    }
    const out = await runSuiteNode(collection, ctx)
    results.push(...out)
  } catch (e) {
    g.__MAGIC_TEST_ERROR__ = errMessage(e)
  }
  g.__MAGIC_TEST_RESULTS__ = results
  try {
    g.__MAGIC_TEST_RESULTS_JSON__ = JSON.stringify(results, (_k, v) => toJsonSafe(v))
  } catch {
    g.__MAGIC_TEST_RESULTS_JSON__ = JSON.stringify([])
  }
  g.__MAGIC_TEST_DONE__ = true
}

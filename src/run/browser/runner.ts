import type {
  SourceMapCache,
  V8ProcessCoverage,
  V8ScriptCoverage,
} from '../../lib/coverage/types.js'
import type { Suite, TestResult } from '../../types.js'

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import log from '@magic/log'
import is from '@magic/types'

import { isArr, isObj } from '../../lib/guards.js'
import { getTestTimeout } from '../lib/getTestTimeout.js'
import { createCdpDriver, type CdpDriver, type CdpPage, type CdpPageEvent } from './drivers/cdp.js'
import { createDefaultInstallDeps, downloadEnabled, installChromium } from './install.js'
import { createDefaultDeps, resolveBrowser } from './resolveBrowser.js'
import { buildGraph, urlFor, type BrowserGraph } from './resolver/index.js'
import { seedProjectAliases } from './resolver/projectAliases.js'
import { startFileServer, type FileServer, type ServedTranspilation } from './server.js'

/**
 * Browser test runner — the node-side orchestrator for `browser: true` tests.
 *
 * `run()` partitions each collected file (partition.ts) and hands the keys of
 * files that contain browser leaves here. For each file:
 *
 *   1. build the import graph (test file + runtime + filter),
 *   2. serve it on an ephemeral loopback file server (on-the-fly TS transpile),
 *   3. open a page in ONE headless Chromium (launched lazily, once per run),
 *   4. poll `__MAGIC_TEST_DONE__`, read the JSON results,
 *   5. convert them to node-shaped `TestResult`s + a `Suite` so they merge,
 *      print, and count exactly like node results.
 *
 * The browser is resolved via resolveBrowser (Chromium → Chrome → Edge, then
 * already-downloaded caches). When none is found: `MAGIC_TEST_BROWSER_MISSING=skip`
 * skips (node results still stand), `MAGIC_TEST_BROWSER_DOWNLOAD=1` / `--browser-download`
 * downloads a cached Chromium via @puppeteer/browsers, the default fails loudly
 * — the summary always accounts for the browser tests either way (a synthetic
 * failure per file).
 *
 * Never throws: harness-level problems come back as `outcome.error` (or
 * `outcome.skipped`) so run() can fold them into the exit code.
 */

/** Env: what to do when no browser is found (`fail` default | `skip`). */
export const BROWSER_MISSING_ENV = 'MAGIC_TEST_BROWSER_MISSING'
export const BROWSER_ARGS_ENV = 'MAGIC_TEST_BROWSER_ARGS'
/** Env: page timeout in ms (default 120000). */
export const BROWSER_TIMEOUT_ENV = 'MAGIC_TEST_BROWSER_TIMEOUT'

const DEFAULT_PAGE_TIMEOUT = 120_000
const POLL_INTERVAL = 100
const DEFAULT_CONCURRENCY = 8

/**
 * Minimal concurrency pool: run `fn` over `items` with at most `limit` in
 * flight; results come back in INPUT order (each worker writes its slot by
 * index). Used to run browser files in parallel pages without unbounded
 * renderer processes.
 */
export const runPool = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = new Array(items.length)
  let next = 0
  const workerCount = Math.min(Math.max(1, limit), items.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index]!, index)
    }
  })
  await Promise.all(workers)
  return results
}

export interface BrowserRunOptions {
  /** Max ms to wait for a page to finish (default: env or 120000). */
  pageTimeout?: number
  /** Launch the browser with a visible window (debugging). */
  headed?: boolean
  /** Explicit browser binary (overrides discovery; still validated). */
  browserPath?: string
  /** Extra Chromium flags (appended to the defaults; env:
   *  MAGIC_TEST_BROWSER_ARGS, whitespace-separated — e.g. WebGPU in
   *  headless: "--enable-unsafe-webgpu --use-angle=swiftshader"). */
  args?: string[]
  /** Max files in flight at once (default 8). Each page is a renderer
   *  process; unbounded parallelism on a large browser suite would balloon
   *  memory. Result order is preserved regardless. */
  concurrency?: number
}

export interface BrowserRunOutcome {
  /** One Suite per file (flat TestResult[] inside), for printSuite + totals. */
  suites: Suite[]
  /** All raw results, for mergeResults (counters + reporting). */
  results: TestResult[]
  /** True when no browser was found AND the skip policy is active. */
  skipped: boolean
  /** Harness-level error (browser missing/invalid, launch failed). */
  error?: string
}

/**
 * Resolve a module to a served `/@fs/` URL, preferring the dist build (the
 * published layout — only `dist` ships) and falling back to the TypeScript
 * source (running from the repo without a build). Both layouts are probed
 * relative to THIS module's URL, so it works installed and in-repo.
 */
const resolveModulePath = (distRel: string, srcRel: string): string => {
  const distPath = fileURLToPath(new URL(distRel, import.meta.url))
  if (fs.existsSync(distPath)) {
    return distPath
  }
  const srcPath = fileURLToPath(new URL(srcRel, import.meta.url))
  if (fs.existsSync(srcPath)) {
    return srcPath
  }
  throw new Error(`browser runtime module not found (looked at ${distPath} and ${srcPath})`)
}

/** Synthetic failure so the summary accounts for a file that never ran. */
export const synthesizeFailure = (fileKey: string, message: string): TestResult => ({
  result: `Error: ${message}`,
  msg: `browser: ${message}`,
  pass: false,
  parent: fileKey,
  name: fileKey,
  expect: undefined,
  expString: undefined,
  key: fileKey,
  pkg: fileKey,
  info: 'browser harness',
})

/** A file's outcome: either real results or one synthetic failure. */
interface FileOutcome {
  results: TestResult[]
  durationMs: number
}

/**
 * Convert the page's V8 script coverage into the node NODE_V8_COVERAGE
 * process-coverage format, so the existing pipeline (loadCoverage ->
 * convertScript -> istanbul merge) consumes browser coverage unchanged.
 *
 * The mapping: a browser script url is `http://host/@fs<abs>`; the file
 * server recorded every served file (requested path -> resolved disk file +
 * inline source map + line lengths). Each covered script becomes a
 * `file://<resolved>` entry (loadCoverage converts file:// urls to absolute
 * paths), and TS files contribute a source-map-cache entry keyed by the same
 * absolute path — convertScript then remaps the V8 ranges onto the original
 * source exactly like it does for node coverage.
 */
export const buildBrowserCoverageDoc = (
  scripts: V8ScriptCoverage[],
  served: Map<string, ServedTranspilation>,
  origin: string,
): V8ProcessCoverage => {
  const result: V8ScriptCoverage[] = []
  const sourceMapCache: SourceMapCache = {}

  for (const script of scripts) {
    if (!script || !is.str(script.url)) {
      continue
    }
    if (!script.url.startsWith(origin)) {
      continue
    }
    const urlPath = script.url.slice(origin.length)
    if (!urlPath.startsWith('/@fs')) {
      continue
    }

    const requested = decodeURIComponent(urlPath.slice('/@fs'.length))
    const entry = served.get(requested)
    if (!entry) {
      continue
    }

    result.push({
      scriptId: script.scriptId,
      url: pathToFileURL(entry.resolved).href,
      functions: Array.isArray(script.functions) ? script.functions : [],
    })

    if (entry.map) {
      sourceMapCache[entry.resolved] = {
        lineLengths: entry.lineLengths,
        data: entry.map,
        url: null,
      }
    }
  }

  return { result, 'source-map-cache': sourceMapCache }
}

/**
 * Write a browser coverage document into the NODE_V8_COVERAGE directory so
 * the parent's report pass (after the child exits) picks it up alongside the
 * node coverage files. No-op when coverage is not enabled.
 */
export const writeBrowserCoverage = (doc: V8ProcessCoverage): boolean => {
  const dir = process.env.NODE_V8_COVERAGE
  if (!dir || doc.result.length === 0) {
    return false
  }
  try {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(
      path.join(dir, `coverage-browser-${process.pid}-${Date.now()}.json`),
      JSON.stringify(doc),
    )
    return true
  } catch (e) {
    log.warn(`[browser] coverage write failed: ${is.error(e) ? e.message : String(e)}`)
    return false
  }
}

/** Run one file's page to completion; resolves (never rejects). */
const runFile = async (
  driver: CdpDriver,
  fileKey: string,
  entryAbs: string,
  shared: { importMap: Record<string, string>; runtimeUrl: string; filterUrl: string },
  pageTimeout: number,
  testTimeout: number,
): Promise<FileOutcome> => {
  const startTime = Date.now()
  const coverageEnabled = Boolean(process.env.NODE_V8_COVERAGE)
  let server: FileServer | null = null
  let page: CdpPage | null = null

  try {
    const graph = buildGraph(entryAbs)
    const importMap = { ...shared.importMap, ...graph.importMap }

    server = await startFileServer({
      importMap,
      runtimeUrl: shared.runtimeUrl,
      filterUrl: shared.filterUrl,
      entryUrl: urlFor(entryAbs),
      context: { pkg: fileKey, parent: fileKey, timeout: testTimeout },
    })

    page = await driver.newPage(server.url, { coverage: coverageEnabled })

    const events: CdpPageEvent[] = []
    page.onEvent(e => events.push(e))

    let done = false
    const deadline = Date.now() + pageTimeout
    while (Date.now() < deadline) {
      done = await page.evaluate<boolean>('globalThis.__MAGIC_TEST_DONE__ === true')
      if (done) {
        break
      }
      await new Promise(r => setTimeout(r, POLL_INTERVAL))
    }

    if (!done) {
      const detail = events.length > 0 ? `; page events: ${JSON.stringify(events.slice(0, 5))}` : ''
      return {
        results: [
          synthesizeFailure(fileKey, `browser page timed out after ${pageTimeout}ms${detail}`),
        ],
        durationMs: Date.now() - startTime,
      }
    }

    // Coverage FIRST (before anything can navigate the page away): the V8
    // ranges describe every script compiled since the profiler started.
    if (coverageEnabled && server) {
      try {
        const scripts = await page.takeCoverage()
        const origin = server.url.replace(/\/$/, '')
        const doc = buildBrowserCoverageDoc(scripts, server.served, origin)
        if (writeBrowserCoverage(doc)) {
          log.info(`[browser] ${fileKey}: captured coverage for ${doc.result.length} script(s)`)
        }
      } catch (e) {
        log.warn(
          `[browser] ${fileKey}: coverage capture failed: ${is.error(e) ? e.message : String(e)}`,
        )
      }
    }

    const pageError = await page.evaluate<string | null>('globalThis.__MAGIC_TEST_ERROR__ ?? null')
    const json = await page.evaluate<string>('globalThis.__MAGIC_TEST_RESULTS_JSON__ ?? "[]"')

    let parsedResults: unknown[] = []
    try {
      const parsed: unknown = JSON.parse(json)
      parsedResults = isArr(parsed) ? parsed : []
    } catch {
      parsedResults = []
    }

    const results = normalizeResults(parsedResults, fileKey)

    if (pageError) {
      // The runtime threw mid-walk: keep the results it produced, but add a
      // synthetic failure so the file is accounted for.
      results.push(synthesizeFailure(fileKey, `browser runtime error: ${pageError}`))
    }

    if (events.length > 0 && results.some(r => !r.pass)) {
      // Surface page-level console/exception output next to failures.
      const eventSummary = events
        .slice(0, 10)
        .map(e => `${e.type}: ${e.text}`)
        .join('\n')
      log.info(`[browser] ${fileKey} page events:\n${eventSummary}`)
    }

    return { results, durationMs: Date.now() - startTime }
  } catch (e) {
    return {
      results: [synthesizeFailure(fileKey, is.error(e) ? e.message : String(e))],
      durationMs: Date.now() - startTime,
    }
  } finally {
    if (page) {
      await page.close().catch(() => {})
    }
    if (server) {
      await server.close().catch(() => {})
    }
  }
}

/**
 * Normalize parsed browser results to the node TestResult shape.
 *
 * The input is `unknown[]` (raw `JSON.parse` output): every field is
 * re-validated, never trusted. JSON.stringify DROPS undefined values, so a
 * key like `expString` can be MISSING after the round-trip — and reporting
 * guards test `'expString' in obj` (isDetailedTestResult). Re-materialize
 * every key explicitly; pkg and parent default to the file key (the runtime
 * sets them from the context, but never trust a hand-rolled collection).
 */
export const normalizeResults = (results: unknown[], fileKey: string): TestResult[] =>
  results.map(raw => {
    const r = isObj(raw) ? raw : {}
    return {
      result: 'result' in r ? r.result : undefined,
      msg: is.str(r.msg) ? r.msg : '',
      pass: Boolean(r.pass),
      parent: (is.str(r.parent) && r.parent) || fileKey,
      name: is.str(r.name) ? r.name : '',
      expect: 'expect' in r ? r.expect : undefined,
      expString: 'expString' in r ? r.expString : undefined,
      key: (is.str(r.key) && r.key) || fileKey,
      pkg: (is.str(r.pkg) && r.pkg) || fileKey,
      info: is.str(r.info) ? r.info : undefined,
      duration: is.number(r.duration) ? r.duration : undefined,
    }
  })

export const toSuite = (fileKey: string, results: TestResult[], durationMs: number): Suite => {
  let pass = 0
  let fail = 0
  for (const r of results) {
    if (r.pass) {
      pass++
    } else {
      fail++
    }
  }
  return {
    pass,
    fail,
    all: results.length,
    name: fileKey,
    parent: fileKey,
    pkg: fileKey,
    tests: results,
    duration: `${durationMs}ms`,
  }
}

/**
 * Run every file key (a `TestSuites` record key — a path relative to
 * `test/`) in a real browser.
 *
 * Never throws: problems come back via `outcome.error` / `outcome.skipped`.
 */
export const runBrowserFiles = async (
  fileKeys: string[],
  options: BrowserRunOptions = {},
): Promise<BrowserRunOutcome> => {
  const empty: BrowserRunOutcome = { suites: [], results: [], skipped: false }

  if (fileKeys.length === 0) {
    return empty
  }

  // 0. Seed the graph resolver with the project vite config's resolve.alias
  // (browser tests then resolve like the dev server; MAGIC_TEST_BROWSER_ALIAS
  // pairs still win as the escape hatch). Best-effort: a broken config just
  // means no project aliases, the env pairs and default resolution carry on.
  try {
    const seeded = await seedProjectAliases(process.cwd())
    if (seeded > 0) {
      log.info(`[browser] seeded ${seeded} alias(es) from the vite config resolve.alias`)
    }
  } catch (e) {
    log.warn(`[browser] vite config alias seeding failed: ${is.error(e) ? e.message : String(e)}`)
  }

  // 1. Resolve a browser (override → Chromium → Chrome → Edge, validated).
  let resolved
  try {
    resolved = await resolveBrowser(createDefaultDeps(), { browserPath: options.browserPath })
  } catch (e) {
    return { ...empty, error: is.error(e) ? e.message : String(e) }
  }

  if (!resolved) {
    const mode = process.env[BROWSER_MISSING_ENV] || 'fail'
    if (mode === 'skip') {
      log.warn(
        `[browser] no Chrome/Chromium/Edge found — skipping ${fileKeys.length} browser test file(s) ` +
          `(${BROWSER_MISSING_ENV}=skip). Install one, download one with ` +
          `'npx puppeteer browsers install chromium' (auto-detected), point --browser / ` +
          `MAGIC_TEST_BROWSER at a binary, or enable --browser-download.`,
      )
      return { ...empty, skipped: true }
    }
    // Opt-in auto-download (browser-less CI): cached, happens once.
    if (downloadEnabled(process.env)) {
      try {
        resolved = await installChromium(createDefaultInstallDeps())
        log.info(
          `[browser] no system browser found — downloaded ${resolved.name} ` +
            `(${resolved.executable})`,
        )
      } catch (e) {
        return { ...empty, error: is.error(e) ? e.message : String(e) }
      }
    }
  }

  if (!resolved) {
    return {
      ...empty,
      error:
        `no usable browser found for ${fileKeys.length} browser test file(s) ` +
        `(looked for Chromium, Chrome, Edge and downloaded caches). Fix any one of: ` +
        `install a system browser; \`npx puppeteer browsers install chromium\` ` +
        `(auto-detected from ~/.cache/puppeteer); enable the opt-in auto-download with ` +
        `--browser-download (MAGIC_TEST_BROWSER_DOWNLOAD=1); set --browser <path> / ` +
        `MAGIC_TEST_BROWSER; or skip with ${BROWSER_MISSING_ENV}=skip.`,
    }
  }

  // 2. Resolve + graph the shared runtime/filter modules ONCE.
  let runtimeAbs: string
  let filterAbs: string
  let shared: { importMap: Record<string, string>; runtimeUrl: string; filterUrl: string }
  try {
    runtimeAbs = resolveModulePath(
      './runtime/index.js',
      '../../../src/run/browser/runtime/index.ts',
    )
    filterAbs = resolveModulePath('./filter.js', '../../../src/run/browser/filter.ts')

    const runtimeGraph: BrowserGraph = buildGraph(runtimeAbs)
    const filterGraph: BrowserGraph = buildGraph(filterAbs)
    shared = {
      importMap: { ...runtimeGraph.importMap, ...filterGraph.importMap },
      runtimeUrl: urlFor(runtimeAbs),
      filterUrl: urlFor(filterAbs),
    }
  } catch (e) {
    return { ...empty, error: is.error(e) ? e.message : String(e) }
  }

  // 3. Launch the browser ONCE for the whole run.
  // Chromium refuses to sandbox as root (containers/CI); add --no-sandbox
  // there, nowhere else. MAGIC_TEST_BROWSER_ARGS lets CLI runs pass extra
  // flags (programmatic options.args win, env is the fallback).
  const defaultArgs = is.fn(process.getuid) && process.getuid() === 0 ? ['--no-sandbox'] : []
  const envArgs = (process.env[BROWSER_ARGS_ENV] || '').trim().split(/\s+/).filter(Boolean)
  const driver = createCdpDriver({
    executable: resolved.executable,
    headed: options.headed,
    args: [...defaultArgs, ...(options.args || envArgs)],
  })

  try {
    await driver.launch()
  } catch (e) {
    await driver.close().catch(() => {})
    return {
      ...empty,
      error: `browser launch failed: ${is.error(e) ? e.message : String(e)}`,
    }
  }

  log.info(
    `[browser] running ${fileKeys.length} browser test file(s) in ${resolved.name} (${resolved.executable})`,
  )

  const pageTimeout =
    options.pageTimeout ??
    (() => {
      const env = parseInt(process.env[BROWSER_TIMEOUT_ENV] || '', 10)
      return Number.isNaN(env) ? DEFAULT_PAGE_TIMEOUT : env
    })()
  const testTimeout = getTestTimeout(undefined)

  const suites: Suite[] = []
  const results: TestResult[] = []

  // Files run in PARALLEL (one browser, one page + server per file), capped
  // by `concurrency`. Result/suite order is preserved (the pool writes by
  // input index), so the merged report is deterministic.
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY)

  const runOne = async (fileKey: string): Promise<FileOutcome> => {
    const entryAbs = path.join(process.cwd(), 'test', fileKey)
    if (!fs.existsSync(entryAbs)) {
      return {
        results: [synthesizeFailure(fileKey, `test file not found: ${entryAbs}`)],
        durationMs: 0,
      }
    }
    return runFile(driver, fileKey, entryAbs, shared, pageTimeout, testTimeout)
  }

  try {
    const outcomes = await runPool(fileKeys, concurrency, runOne)
    for (let i = 0; i < fileKeys.length; i++) {
      const outcome = outcomes[i]!
      results.push(...outcome.results)
      suites.push(toSuite(fileKeys[i]!, outcome.results, outcome.durationMs))
    }
  } finally {
    await driver.close().catch(() => {})
  }

  return { suites, results, skipped: false }
}

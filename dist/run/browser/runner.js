import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import log from '@magic/log';
import { getTestTimeout } from '../lib/getTestTimeout.js';
import { createCdpDriver } from './drivers/cdp.js';
import { createDefaultDeps, resolveBrowser } from './resolveBrowser.js';
import { buildGraph, urlFor } from './resolver/index.js';
import { startFileServer } from './server.js';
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
 * The browser is resolved via resolveBrowser (Chromium → Chrome → Edge). When
 * none is found: `MAGIC_TEST_BROWSER_MISSING=skip` skips (node results still
 * stand), the default fails loudly — the summary always accounts for the
 * browser tests either way (a synthetic failure per file).
 *
 * Never throws: harness-level problems come back as `outcome.error` (or
 * `outcome.skipped`) so run() can fold them into the exit code.
 */
/** Env: what to do when no browser is found (`fail` default | `skip`). */
export const BROWSER_MISSING_ENV = 'MAGIC_TEST_BROWSER_MISSING';
/** Env: page timeout in ms (default 120000). */
export const BROWSER_TIMEOUT_ENV = 'MAGIC_TEST_BROWSER_TIMEOUT';
const DEFAULT_PAGE_TIMEOUT = 120_000;
const POLL_INTERVAL = 100;
/**
 * Resolve a module to a served `/@fs/` URL, preferring the dist build (the
 * published layout — only `dist` ships) and falling back to the TypeScript
 * source (running from the repo without a build). Both layouts are probed
 * relative to THIS module's URL, so it works installed and in-repo.
 */
const resolveModulePath = (distRel, srcRel) => {
    const distPath = fileURLToPath(new URL(distRel, import.meta.url));
    if (fs.existsSync(distPath)) {
        return distPath;
    }
    const srcPath = fileURLToPath(new URL(srcRel, import.meta.url));
    if (fs.existsSync(srcPath)) {
        return srcPath;
    }
    throw new Error(`browser runtime module not found (looked at ${distPath} and ${srcPath})`);
};
/** Synthetic failure so the summary accounts for a file that never ran. */
export const synthesizeFailure = (fileKey, message) => ({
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
});
/** Run one file's page to completion; resolves (never rejects). */
const runFile = async (driver, fileKey, entryAbs, shared, options, pageTimeout, testTimeout) => {
    const startTime = Date.now();
    let server = null;
    let page = null;
    try {
        const graph = buildGraph(entryAbs);
        const importMap = { ...shared.importMap, ...graph.importMap };
        server = await startFileServer({
            importMap,
            runtimeUrl: shared.runtimeUrl,
            filterUrl: shared.filterUrl,
            entryUrl: urlFor(entryAbs),
            context: { pkg: fileKey, parent: fileKey, timeout: testTimeout },
        });
        page = await driver.newPage(server.url);
        const events = [];
        page.onEvent(e => events.push(e));
        let done = false;
        const deadline = Date.now() + pageTimeout;
        while (Date.now() < deadline) {
            done = await page.evaluate('globalThis.__MAGIC_TEST_DONE__ === true');
            if (done) {
                break;
            }
            await new Promise(r => setTimeout(r, POLL_INTERVAL));
        }
        if (!done) {
            const detail = events.length > 0 ? `; page events: ${JSON.stringify(events.slice(0, 5))}` : '';
            return {
                results: [synthesizeFailure(fileKey, `browser page timed out after ${pageTimeout}ms${detail}`)],
                durationMs: Date.now() - startTime,
            };
        }
        const pageError = await page.evaluate('globalThis.__MAGIC_TEST_ERROR__ ?? null');
        const json = await page.evaluate('globalThis.__MAGIC_TEST_RESULTS_JSON__ ?? "[]"');
        let results;
        try {
            const parsed = JSON.parse(json);
            results = Array.isArray(parsed) ? parsed : [];
        }
        catch {
            results = [];
        }
        results = normalizeResults(results, fileKey);
        if (pageError) {
            // The runtime threw mid-walk: keep the results it produced, but add a
            // synthetic failure so the file is accounted for.
            results.push(synthesizeFailure(fileKey, `browser runtime error: ${pageError}`));
        }
        if (events.length > 0 && results.some(r => !r.pass)) {
            // Surface page-level console/exception output next to failures.
            const eventSummary = events
                .slice(0, 10)
                .map(e => `${e.type}: ${e.text}`)
                .join('\n');
            log.info(`[browser] ${fileKey} page events:\n${eventSummary}`);
        }
        return { results, durationMs: Date.now() - startTime };
    }
    catch (e) {
        return {
            results: [synthesizeFailure(fileKey, e instanceof Error ? e.message : String(e))],
            durationMs: Date.now() - startTime,
        };
    }
    finally {
        if (page) {
            await page.close().catch(() => { });
        }
        if (server) {
            await server.close().catch(() => { });
        }
    }
};
/**
 * Normalize parsed browser results to the node TestResult shape.
 *
 * JSON.stringify DROPS undefined values, so a key like `expString` can be
 * MISSING after the round-trip — and reporting guards test `'expString' in
 * obj` (isDetailedTestResult). Re-materialize every key explicitly; pkg and
 * parent default to the file key (the runtime sets them from the context, but
 * never trust a hand-rolled collection).
 */
export const normalizeResults = (results, fileKey) => results.map(r => ({
    result: 'result' in r ? r.result : undefined,
    msg: 'msg' in r ? r.msg : '',
    pass: Boolean(r.pass),
    parent: r.parent || fileKey,
    name: 'name' in r ? r.name : '',
    expect: 'expect' in r ? r.expect : undefined,
    expString: 'expString' in r ? r.expString : undefined,
    key: r.key || fileKey,
    pkg: r.pkg || fileKey,
    info: 'info' in r ? r.info : undefined,
    duration: 'duration' in r ? r.duration : undefined,
}));
export const toSuite = (fileKey, results, durationMs) => {
    let pass = 0;
    let fail = 0;
    for (const r of results) {
        if (r.pass) {
            pass++;
        }
        else {
            fail++;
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
    };
};
/**
 * Run every file key (a `TestSuites` record key — a path relative to
 * `test/`) in a real browser.
 *
 * Never throws: problems come back via `outcome.error` / `outcome.skipped`.
 */
export const runBrowserFiles = async (fileKeys, options = {}) => {
    const empty = { suites: [], results: [], skipped: false };
    if (fileKeys.length === 0) {
        return empty;
    }
    // 1. Resolve a browser (override → Chromium → Chrome → Edge, validated).
    let resolved;
    try {
        resolved = await resolveBrowser(createDefaultDeps(), { browserPath: options.browserPath });
    }
    catch (e) {
        return { ...empty, error: e instanceof Error ? e.message : String(e) };
    }
    if (!resolved) {
        const mode = process.env[BROWSER_MISSING_ENV] || 'fail';
        if (mode === 'skip') {
            log.warn(`[browser] no Chrome/Chromium/Edge found — skipping ${fileKeys.length} browser test file(s) ` +
                `(${BROWSER_MISSING_ENV}=skip). Install one, point --browser / MAGIC_TEST_BROWSER at a binary, ` +
                `or install a cached Chromium via @puppeteer/browsers.`);
            return { ...empty, skipped: true };
        }
        return {
            ...empty,
            error: `no usable browser found for ${fileKeys.length} browser test file(s) ` +
                `(looked for Chromium, Chrome, Edge). Install one, set --browser <path> / ` +
                `MAGIC_TEST_BROWSER, or opt into skipping with ${BROWSER_MISSING_ENV}=skip.`,
        };
    }
    // 2. Resolve + graph the shared runtime/filter modules ONCE.
    let runtimeAbs;
    let filterAbs;
    let shared;
    try {
        runtimeAbs = resolveModulePath('./runtime/index.js', '../../../src/run/browser/runtime/index.ts');
        filterAbs = resolveModulePath('./filter.js', '../../../src/run/browser/filter.ts');
        const runtimeGraph = buildGraph(runtimeAbs);
        const filterGraph = buildGraph(filterAbs);
        shared = {
            importMap: { ...runtimeGraph.importMap, ...filterGraph.importMap },
            runtimeUrl: urlFor(runtimeAbs),
            filterUrl: urlFor(filterAbs),
        };
    }
    catch (e) {
        return { ...empty, error: e instanceof Error ? e.message : String(e) };
    }
    // 3. Launch the browser ONCE for the whole run.
    // Chromium refuses to sandbox as root (containers/CI); add --no-sandbox
    // there, nowhere else.
    const defaultArgs = typeof process.getuid === 'function' && process.getuid() === 0 ? ['--no-sandbox'] : [];
    const driver = createCdpDriver({
        executable: resolved.executable,
        headed: options.headed,
        args: [...defaultArgs, ...(options.args || [])],
    });
    try {
        await driver.launch();
    }
    catch (e) {
        await driver.close().catch(() => { });
        return { ...empty, error: `browser launch failed: ${e instanceof Error ? e.message : String(e)}` };
    }
    log.info(`[browser] running ${fileKeys.length} browser test file(s) in ${resolved.name} (${resolved.executable})`);
    const pageTimeout = options.pageTimeout ??
        (() => {
            const env = parseInt(process.env[BROWSER_TIMEOUT_ENV] || '', 10);
            return Number.isNaN(env) ? DEFAULT_PAGE_TIMEOUT : env;
        })();
    const testTimeout = getTestTimeout(undefined);
    const suites = [];
    const results = [];
    try {
        for (const fileKey of fileKeys) {
            const entryAbs = path.join(process.cwd(), 'test', fileKey);
            if (!fs.existsSync(entryAbs)) {
                const outcome = {
                    results: [synthesizeFailure(fileKey, `test file not found: ${entryAbs}`)],
                    durationMs: 0,
                };
                results.push(...outcome.results);
                suites.push(toSuite(fileKey, outcome.results, outcome.durationMs));
                continue;
            }
            const outcome = await runFile(driver, fileKey, entryAbs, shared, options, pageTimeout, testTimeout);
            results.push(...outcome.results);
            suites.push(toSuite(fileKey, outcome.results, outcome.durationMs));
        }
    }
    finally {
        await driver.close().catch(() => { });
    }
    return { suites, results, skipped: false };
};
//# sourceMappingURL=runner.js.map
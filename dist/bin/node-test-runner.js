#!/usr/bin/env node
/**
 * --native runner: runs the same test files on node:test (describe/it) as a
 * cross-check of the unit runner (src/run/suite.ts) and against Node's own
 * test semantics. Deliberately a SEPARATE implementation, not a wrapper:
 * node --test's lifecycle (hoisted describe/it, per-file processes, its own
 * coverage via NODE_V8_COVERAGE re-exec) differs structurally from the unit
 * runner.
 *
 * Known divergences (OPEN_ISSUES §7 P1.5):
 * - the pass/fail evaluation is shared (`evaluateTestResult` — "the shared
 *   evaluator"), so decisions stay in sync with the unit runner; component
 *   mounts and $app shims mirror its executeTest. Runner STRUCTURE (file
 *   discovery, describe/it registration, hook lifecycle) does not.
 * - no sharding and no adaptive worker throttling: --native is a single
 *   node --test process.
 * - coverage comes from NODE_V8_COVERAGE via a re-exec, not the unit
 *   runner's coverage pipeline.
 * - hook files are discovered by basename against the canonical list in
 *   src/lib/hookFiles.ts; EVERY file matching a canonical name runs (the
 *   old `.find()` dropped all but the first on duplicate basenames).
 *
 * Use it for semantic cross-validation, not as a drop-in for normal runs.
 */
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx, extraExtensions, ignoreCase) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        if (extraExtensions) {
            for (var extension in extraExtensions) {
                var suffix = path.slice(-extension.length);
                if (suffix === extension || ignoreCase && suffix.toLowerCase() === extension.toLowerCase()) {
                    var output = extraExtensions[extension];
                    return output === extension ? path : path.slice(0, -extension.length) + output;
                }
            }
        }
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Register the loader hooks BEFORE any test file is imported: registerLoader
// registers the synchronous module.registerHooks() hooks synchronously, and
// awaiting the import guarantees they are live before the first test import.
await import(__rewriteRelativeImportExtension(path.join(__dirname, 'lib/registerLoader.js')));
import { describe, before, after, beforeEach, afterEach, it } from 'node:test';
import cli from '@magic/cli';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR } from '../constants.js';
import { beginTimerScope } from '../lib/dom/globals.js';
import { writeDtsCoverageResults } from '../lib/dts/coverageResults.js';
import { buildDtsTestSuites } from '../lib/dts/index.js';
import { getFNS } from '../lib/getFNS.js';
import { isFn, isObj } from '../lib/guards.js';
import { isBeforeAllFile, isAfterAllFile, beforeAllFileNames, afterAllFileNames, } from '../lib/hookFiles.js';
import { stats, warnLazySuite, lazySuiteWarning } from '../lib/index.js';
import { partitionCollection } from '../run/browser/partition.js';
import { evaluateTestResult, getTestTimeout } from '../run/lib/index.js';
import { maybeInjectMagic } from './lib/index.js';
import { getDtsExcludes } from './unit.js';
const cwd = process.cwd();
const testDir = path.join(cwd, 'test');
const EXCLUDED_DIRS = ['node_modules', '.tmp', '.git'];
const INCLUDED_EXTENSIONS = ['.js', '.ts', '.mjs'];
const discoveredFiles = [];
/**
 * Record keys (path under test/) of files whose DEFAULT export has
 * `browser: true` leaves, collected by processFile. registerTests runs these
 * through the browser runner and registers the results as node:test suites.
 * (Named-export browser tests are not routed here — like the unit runner,
 * only the default export is collected as a suite.)
 */
export const browserFileKeys = [];
// Hook file names/order: canonical list lives in src/lib/hookFiles.ts
export const scanDir = async (dir) => {
    const exists = await fs.exists(dir);
    if (!exists) {
        return;
    }
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!EXCLUDED_DIRS.includes(entry.name) && !entry.name.startsWith('.')) {
                await scanDir(fullPath);
            }
        }
        else if (entry.isFile()) {
            const ext = path.extname(entry.name);
            if (INCLUDED_EXTENSIONS.includes(ext)) {
                discoveredFiles.push(fullPath);
            }
        }
    }
};
export const extractExport = async (filePath) => {
    try {
        const mod = await import(__rewriteRelativeImportExtension(filePath));
        return mod;
    }
    catch (err) {
        // Never swallow an import failure: a silently skipped file means a green
        // run that never executed those tests. Recorded and reported as failing
        // tests by registerCollectionErrors().
        collectionErrors.push({ file: filePath, error: err });
        return null;
    }
};
/**
 * Files that failed to import during discovery (native runner).
 *
 * Same contract as the unit runner: a dropped test file fails the run instead
 * of quietly reducing coverage. Opt out with MAGIC_TEST_ALLOW_PARTIAL=1.
 */
export const collectionErrors = [];
export const getCollectionErrors = () => [
    ...collectionErrors,
];
/** Test hook: drop recorded import errors (module state shared by a suite). */
export const resetCollectionErrorsForTests = () => {
    collectionErrors.length = 0;
};
/**
 * Report dropped files as failing node:test cases (named by file), so
 * `node --test` exits non-zero with the file and the import error in the
 * output. Runs before the suites are registered.
 */
export const registerCollectionErrors = () => {
    if (collectionErrors.length === 0) {
        return;
    }
    const allowPartial = process.env.MAGIC_TEST_ALLOW_PARTIAL === '1';
    console.error(`${collectionErrors.length} test file(s) failed to load${allowPartial ? ' (MAGIC_TEST_ALLOW_PARTIAL=1)' : ''}:`);
    for (const { file, error } of collectionErrors) {
        console.error(`  ${file}: ${is.error(error) ? error.message : String(error)}`);
    }
    if (allowPartial) {
        return;
    }
    describe('collection', () => {
        for (const { file, error } of collectionErrors) {
            it(`failed to load ${file}`, () => {
                throw is.error(error) ? error : new Error(String(error));
            });
        }
    });
};
// Collect all beforeAll and afterAll hooks with their filenames. `fn` returns
// unknown: a beforeAll file may return a cleanup function (collected by the
// caller), an afterAll file nothing — the hook files are user modules.
const beforeAllHooks = [];
const afterAllHooks = [];
const beforeAllCleanup = [];
const processHookFiles = async () => {
    const filesToProcess = [...discoveredFiles];
    for (const filePath of filesToProcess) {
        const fileName = path.basename(filePath);
        // Check if this is a beforeAll variant (case-sensitive matching)
        if (isBeforeAllFile(fileName)) {
            const mod = await extractExport(filePath);
            if (mod && isFn(mod.default)) {
                beforeAllHooks.push({ file: fileName, fn: mod.default });
            }
            discoveredFiles.splice(discoveredFiles.indexOf(filePath), 1);
        }
        // Check if this is an afterAll variant (case-sensitive matching)
        else if (isAfterAllFile(fileName)) {
            const mod = await extractExport(filePath);
            if (mod && isFn(mod.default)) {
                afterAllHooks.push({ file: fileName, fn: mod.default });
            }
            discoveredFiles.splice(discoveredFiles.indexOf(filePath), 1);
        }
    }
};
export const getTestName = (testObj, filePath, index) => {
    if (testObj.info) {
        return String(testObj.info);
    }
    if (testObj.name) {
        return String(testObj.name);
    }
    if (testObj.fn && is.function(testObj.fn) && testObj.fn.name) {
        return String(testObj.fn.name);
    }
    const baseName = path.basename(filePath, path.extname(filePath));
    return `${baseName} ${index + 1}`;
};
/** Display name for a nested suite entry (no name/info of its own). */
const nestedSuiteName = (testObj, filePath, index) => {
    if (testObj.name) {
        return String(testObj.name);
    }
    if (testObj.info) {
        return String(testObj.info);
    }
    const baseName = path.basename(filePath, path.extname(filePath));
    return `${baseName} nested ${index + 1}`;
};
export const convertTest = async (testObj, filePath, index) => {
    const testName = getTestName(testObj, filePath, index);
    // One invocation of the test — the unit runner's executeTest equivalent:
    // a component test mounts per run (inside the $app context), a promise fn
    // is awaited, a function fn is called with an empty context, anything else
    // is a literal result.
    const invoke = async () => {
        let fn = testObj.fn;
        const fnExists = 'fn' in testObj && !is.undefined(testObj.fn);
        if (!fnExists && 'is' in testObj) {
            fn = () => testObj.is;
        }
        if (!fnExists) {
            return undefined;
        }
        if (testObj.component) {
            const { mount } = await import(__rewriteRelativeImportExtension(path.join(__dirname, '..', 'lib', 'svelte', 'mount.js')));
            // Same shim instance the mount (and the compiled components' baked-in
            // $app/state imports) use — the AsyncLocalStorage context must be
            // entered from this exact module or the re-render sees the default.
            const { runWithContext } = await import(__rewriteRelativeImportExtension(path.join(__dirname, '..', 'lib', 'svelte', 'shims', '$app', 'state.js')));
            let componentFile, componentProps;
            if (is.string(testObj.component)) {
                componentFile = testObj.component;
                componentProps = testObj.props || {};
            }
            else if (Array.isArray(testObj.component)) {
                // Array.isArray keeps the tuple type ([string, props?]) — the generic
                // is.array would widen it to any[] and force element casts.
                componentFile = testObj.component[0];
                componentProps = testObj.component[1] || {};
            }
            const { target, component, unmount, css, ctx } = await mount(componentFile, {
                props: componentProps,
            });
            try {
                if (is.function(fn)) {
                    // Run the test fn inside the mounted component's $app context,
                    // mirroring executeTest: interactions (clicks, form submits) that
                    // re-read $app/state must see the url/data/routeId the test set via
                    // props — not the default context.
                    return await runWithContext(ctx, async () => fn({ target, component, unmount, css }));
                }
                return undefined;
            }
            finally {
                await unmount();
                target.remove();
            }
        }
        if (is.promise(fn)) {
            return await fn;
        }
        if (is.function(fn)) {
            return await fn({});
        }
        return fn;
    };
    const testFn = async () => {
        /*
         * `runs` mirrors the unit runner (runTestCore): the test executes N
         * times, EVERY run must pass, and the reported failure is the last one
         * (unit's last-wins). A run that throws ends the test with that error —
         * the same as a single-run failure. The test still counts as ONE test in
         * the run summary, in both runners.
         */
        const runs = testObj.runs ?? 1;
        const hasExpect = 'expect' in testObj;
        const expect = hasExpect ? testObj.expect : true;
        let failure = null;
        for (let i = 0; i < runs; i++) {
            const result = await invoke();
            // Use the shared evaluator so semantics stay in sync with the main runner
            const evalResult = await evaluateTestResult(result, expect);
            if (!evalResult.pass) {
                failure = { result, expect };
            }
        }
        if (failure) {
            throw new Error(`Expected: ${JSON.stringify(failure.expect)}\nGot: ${JSON.stringify(failure.result)}`);
        }
    };
    return {
        name: testName,
        fn: testFn,
        before: testObj.before,
        after: testObj.after,
        // Same resolution as the unit runner (per-test option, then
        // MAGIC_TEST_TIMEOUT, then the default) — t --native is a consumer path,
        // so a hung test fails there too instead of running forever.
        timeout: getTestTimeout(testObj.timeout),
    };
};
/**
 * `suiteKey` is the name the unit runner knows this suite under (the file's
 * record key) — it is what the single-test FN filter matches against. Omit
 * it for suites the unit runner never runs under any name (named exports).
 *
 * `lazyWarnings` optionally collects the labels of function values found
 * where tests are expected (they are skipped, not expanded — the caller
 * warns from the collected labels; see processFile). Direct callers that
 * omit it get the silent skip.
 */
export const convertSuite = async (tests, filePath, suiteKey, lazyWarnings) => {
    if (!tests) {
        return [];
    }
    if (is.promise(tests)) {
        // An unawaited async factory: `export default gen()` exports a promise.
        // The unit runner's async importFile unwraps it implicitly; unwrap here
        // too so both runners execute the generated tests instead of one running
        // them and the other silently skipping.
        return convertSuite(await tests, filePath, suiteKey, lazyWarnings);
    }
    if (is.function(tests)) {
        // Function-valued suites are NOT expanded: dynamic test generation
        // belongs at the top level of the module (`const tests = await gen();
        // export default tests`) — it runs at import, works in every runner,
        // and turns a generation failure into a named collection error instead
        // of a throw mid-conversion. The unit runner never ran function suites
        // either; expanding here would run tests in one runner and silently
        // skip them in the other.
        lazyWarnings?.push(suiteKey ?? path.basename(filePath));
        return [];
    }
    if (is.array(tests)) {
        const converted = [];
        for (let i = 0; i < tests.length; i++) {
            const testObj = tests[i];
            if (testObj && is.object(testObj)) {
                const obj = testObj;
                // Nested suite: an object with `tests` and no own `fn` — the same
                // detection the unit runner uses (runTest delegates to runSuite when
                // there is no fn). Converting it as a plain test would register a
                // junk case (no fn → result undefined) and never run its tests.
                if (!('fn' in obj) && is.array(obj.tests)) {
                    const nestedTests = await convertSuite(obj.tests, filePath, undefined, lazyWarnings);
                    converted.push({
                        name: nestedSuiteName(obj, filePath, i),
                        fn: async () => { },
                        suite: { tests: nestedTests, hooks: obj },
                    });
                    continue;
                }
                const convertedTest = await convertTest(testObj, filePath, i);
                if (convertedTest) {
                    converted.push(convertedTest);
                }
            }
        }
        return converted;
    }
    if (is.objectNative(tests)) {
        const obj = tests;
        // A bare single-test object (own fn) IS the suite, not a container of
        // suites: the unit runner runs it only when the FN env names it
        // (runTestObject's getFNS filter). Recursing into it instead would
        // invoke the fn/before hooks at conversion time — side effects with no
        // cleanup (a before hook's env write would leak).
        if ('fn' in obj) {
            if (suiteKey !== undefined && getFNS().includes(suiteKey)) {
                const convertedTest = await convertTest(obj, filePath, 0);
                return convertedTest ? [convertedTest] : [];
            }
            return [];
        }
        const entries = Object.entries(tests);
        const converted = [];
        for (const [key, value] of entries) {
            if (key === 'beforeAll' ||
                key === 'afterAll' ||
                key === 'beforeEach' ||
                key === 'afterEach') {
                continue;
            }
            if (is.function(value)) {
                // Not a lazy-suite factory — generate at the top level instead
                // (see the function branch above). Collected so the caller warns.
                lazyWarnings?.push(`${path.basename(filePath)}:${key}`);
                continue;
            }
            else if (is.array(value)) {
                const arrTests = await convertSuite(value, filePath, undefined, lazyWarnings);
                converted.push(...arrTests);
            }
            else if (is.objectNative(value)) {
                const v = value;
                if (!('fn' in v) && is.array(v.tests)) {
                    // Nested suite under a key (e.g. `forms: { beforeAll, tests }`)
                    const nestedTests = await convertSuite(v.tests, filePath, undefined, lazyWarnings);
                    converted.push({
                        name: key,
                        fn: async () => { },
                        suite: { tests: nestedTests, hooks: v },
                    });
                    continue;
                }
                if ('fn' in v) {
                    // Single-test object suite under a key: same rule as a bare one —
                    // runs only when the FN env names it, and never recursed into
                    // (recursion would invoke fn/before hooks at conversion time).
                    if (is.function(v.fn) && getFNS().includes(key)) {
                        const convertedTest = await convertTest(v, filePath, 0);
                        if (convertedTest) {
                            converted.push(convertedTest);
                        }
                    }
                    continue;
                }
                const objTests = await convertSuite(value, filePath, undefined, lazyWarnings);
                converted.push(...objTests);
            }
        }
        return converted;
    }
    return [];
};
export const processFile = async (filePath) => {
    const mod = await extractExport(filePath);
    if (!mod) {
        return [];
    }
    const fileName = path.basename(filePath);
    if (is.undefined(mod) || is.null(mod)) {
        return [];
    }
    const suites = [];
    if (mod.default && !warnLazySuite(mod.default, fileName)) {
        const suiteName = fileName.replace(/\.(js|ts|mjs)$/, '');
        // The unit runner keys file suites by their path under test/ (see
        // readRecursive) and matches that name against the FN env filter for
        // single-test object exports — pass the same key.
        const recordKey = filePath.replace(testDir, '');
        const lazyWarnings = [];
        // Browser leaves run in a real browser (registerTests collects the file
        // via browserFileKeys and runs it through the browser runner); only the
        // node leaves are converted to node:test items here. Containment: a file
        // with no browser leaves converts the ORIGINAL collection, so the
        // non-browser path is untouched.
        const { nodeTests, hasBrowser } = partitionCollection(mod.default);
        if (hasBrowser) {
            browserFileKeys.push(recordKey);
        }
        const nodeCollection = hasBrowser ? nodeTests : mod.default;
        const tests = await convertSuite(nodeCollection, filePath, recordKey, lazyWarnings);
        for (const label of lazyWarnings) {
            log.warn(lazySuiteWarning(label));
        }
        if (tests.length > 0) {
            suites.push({ name: suiteName, tests, hooks: nodeCollection });
        }
    }
    const namedExports = Object.keys(mod).filter(k => k !== 'default');
    for (const exportName of namedExports) {
        const exportValue = mod[exportName];
        if (warnLazySuite(exportValue, `${fileName}.${exportName}`)) {
            continue;
        }
        // No suite key: the unit runner does not collect named exports as suites
        // of their own, so a single-test object there must not run natively.
        const lazyWarnings = [];
        const tests = await convertSuite(exportValue, filePath, undefined, lazyWarnings);
        for (const label of lazyWarnings) {
            log.warn(lazySuiteWarning(label));
        }
        if (tests.length > 0) {
            suites.push({
                name: `${fileName.replace(/\.(js|ts|mjs)$/, '')}_${exportName}`,
                tests,
                hooks: exportValue,
            });
        }
    }
    return suites;
};
/**
 * Run one converted test inside a per-test timer scope: every timer the test
 * schedules (before/fn/after hooks included) is swept when the test ends —
 * the same guarantee the unit runner's workers give via beginTimerScope, so
 * a leaked fire-and-forget timer can never fire into a later test.
 */
const runTestItem = async (testObj) => {
    const scope = beginTimerScope();
    try {
        await scope.run(async () => {
            let testAfter;
            const before = testObj.before;
            if (before && (isFn(before) || is.promise(before))) {
                const result = isFn(before) ? await before(testObj) : await before;
                if (isFn(result)) {
                    testAfter = result;
                }
            }
            try {
                await testObj.fn();
            }
            finally {
                if (testAfter) {
                    testAfter();
                }
                if (testObj.after) {
                    testObj.after();
                }
            }
        });
    }
    finally {
        scope.end();
    }
};
/**
 * Register converted test items. Nested suites (entries converted from
 * `{ tests, hooks }` objects) become nested describe() blocks carrying their
 * own hooks, mirroring the unit runner's suite delegation.
 */
const registerTestItems = (items) => {
    for (const testObj of items) {
        if (testObj.suite) {
            const nested = testObj.suite;
            describe(testObj.name, () => {
                wireSuiteHooks(nested.hooks, nested.tests);
                registerTestItems(nested.tests);
            });
            continue;
        }
        it(testObj.name, { timeout: testObj.timeout }, () => runTestItem(testObj));
    }
};
/**
 * Wire a suite's hooks onto the enclosing describe(): beforeAll/afterAll run
 * once around its tests, beforeEach/afterEach around every test of the suite
 * (node:test scopes them to the suite they are registered in — nested suites
 * get their own wiring). `suiteArg` is what the hooks receive (the unit
 * runner passes the suite list / test list depending on the hook).
 */
const wireSuiteHooks = (hooks, suiteArg) => {
    const h = isObj(hooks) ? hooks : {};
    let beforeAllCleanup = null;
    const beforeAll = h.beforeAll;
    if (isFn(beforeAll)) {
        before(async () => {
            const result = await beforeAll(suiteArg);
            if (isFn(result)) {
                beforeAllCleanup = result;
            }
            return undefined;
        });
        after(async () => {
            if (beforeAllCleanup) {
                await beforeAllCleanup();
            }
        });
    }
    const afterAll = h.afterAll;
    if (isFn(afterAll)) {
        after(async () => {
            await afterAll(suiteArg);
        });
    }
    // (not named beforeEach/afterEach — those are the node:test registrars)
    const eachBefore = h.beforeEach;
    if (isFn(eachBefore)) {
        beforeEach(async () => {
            await eachBefore();
        });
    }
    const eachAfter = h.afterEach;
    if (isFn(eachAfter)) {
        afterEach(async () => {
            await eachAfter();
        });
    }
};
/**
 * A browser `TestResult` becomes a node:test item that asserts its ALREADY
 * KNOWN outcome — the browser run happened during collection (registerTests),
 * so the `it()` body only re-throws a failure. The name prefers the test's
 * `info`, then the cleaned fn source (`msg`), then the suite/file name.
 */
const browserResultToTestItem = (r) => ({
    name: r.info || r.msg || r.name || 'browser test',
    fn: async () => {
        if (!r.pass) {
            throw new Error(`Expected: ${JSON.stringify(r.expString)}\nGot: ${JSON.stringify(r.result)}`);
        }
    },
});
/**
 * Run every `browser: true` file through a real browser (once for all files)
 * and turn the results into node:test suites. The browser runs HERE — during
 * registration — so by the time these suites are registered each browser
 * test's outcome is known and becomes an `it()` asserting it.
 *
 * Mirrors the unit runner's browser phase: a harness-level failure (no browser
 * and not skipping, launch failed) becomes one failing case so `node --test`
 * exits non-zero with the reason; `skipped` (no browser + skip policy) registers
 * nothing (node results stand, runBrowserFiles already warned).
 */
const collectBrowserSuites = async (fileKeys) => {
    // Lazy import: the browser machinery (CDP driver, file server, resolver)
    // is only loaded when a file actually has browser tests.
    const { runBrowserFiles } = await import('../run/browser/runner.js');
    const outcome = await runBrowserFiles(fileKeys);
    if (outcome.error) {
        return [
            {
                name: 'browser',
                tests: [
                    {
                        name: `browser harness failed: ${outcome.error}`,
                        fn: async () => {
                            throw new Error(outcome.error);
                        },
                    },
                ],
                hooks: {},
            },
        ];
    }
    if (outcome.skipped) {
        return [];
    }
    return outcome.suites.map((suite) => ({
        // suite.name is the file record key (e.g. `/run/browserLive.ts`); the
        // describe name is the basename without extension, matching the node
        // suites' naming.
        name: path.basename(suite.name, path.extname(suite.name)),
        // toSuite builds FLAT result suites; TestResult.pass is a boolean while
        // Suite.pass is a number — a sound discriminator for the union.
        tests: suite.tests
            .filter((t) => is.boolean(t.pass))
            .map(browserResultToTestItem),
        hooks: {},
    }));
};
const registerTests = async () => {
    const allSuites = [];
    // processFile collects browser file keys as it goes; start clean so a
    // re-registration never double-runs (and direct processFile callers in the
    // test suite cannot leak keys into a real run).
    browserFileKeys.length = 0;
    for (const filePath of discoveredFiles) {
        const suites = await processFile(filePath);
        allSuites.push(...suites);
    }
    // Virtual .d.ts type-check suites (one test per declared symbol plus a
    // "file compiles" test per declaration file), matching `npm run test`'s
    // collection. The checks run off-thread (see lib/dts/typeCheckDts), so
    // building them here never blocks the test loop. Disable with
    // MAGIC_TEST_SKIP_DTS_TESTS=1.
    if (!process.env.MAGIC_TEST_SKIP_DTS_TESTS) {
        try {
            const { suites: dtsSuites, results: dtsResults } = await buildDtsTestSuites(cwd, getDtsExcludes());
            for (const [key, suite] of Object.entries(dtsSuites)) {
                const tests = await convertSuite(suite, key);
                if (tests.length > 0) {
                    allSuites.push({ name: key, tests, hooks: {} });
                }
            }
            // hand the per-file verdicts to the parent so the coverage report can
            // count declaration files as covered (no-op without the env)
            await writeDtsCoverageResults(dtsResults);
        }
        catch (e) {
            // d.ts test generation must never break test collection
            console.error('Failed to generate .d.ts type tests:', e);
        }
    }
    // Import errors are only known once every file has been imported, so the
    // report has to come after the loop above (and before the suites are
    // registered, so the failures show up first in the output).
    registerCollectionErrors();
    // Run all beforeAll hooks in the defined order AFTER suites are collected
    // (matching t.ts/run.ts behavior - beforeAll runs once after all test files are loaded)
    for (const fileName of beforeAllFileNames) {
        // EVERY file matching this canonical name — duplicate basenames in
        // different directories all run (the old .find() silently dropped all
        // but the first match; OPEN_ISSUES §7 P1.5).
        for (const hook of beforeAllHooks.filter(h => h.file === fileName)) {
            const result = await hook.fn();
            if (isFn(result)) {
                beforeAllCleanup.push(result);
            }
        }
    }
    // Browser tests: processFile recorded the files whose default export has
    // `browser: true` leaves. Run them through a real browser now (once for all
    // files) and register the results as node:test suites alongside the node
    // ones — so `t --native` runs browser tests in Chromium, not on node.
    if (browserFileKeys.length > 0) {
        const browserSuites = await collectBrowserSuites(browserFileKeys);
        allSuites.push(...browserSuites);
    }
    for (const suite of allSuites) {
        describe(suite.name, () => {
            wireSuiteHooks(suite.hooks, allSuites);
            registerTestItems(suite.tests);
        });
    }
    after(async () => {
        // 1. Run all afterAll hooks in order — every file matching each canonical
        // name (duplicate basenames across directories all run; same fix as the
        // beforeAll loop above).
        for (const fileName of afterAllFileNames) {
            for (const hook of afterAllHooks.filter(h => h.file === fileName)) {
                await hook.fn();
            }
        }
        // 2. Run all beforeAll cleanup handlers (in order they were collected)
        for (const cleanup of beforeAllCleanup) {
            await cleanup();
        }
        // 3. Clean up temp directory
        const tmpDir = path.join(CACHE_DIR, '.tmp');
        const exists = await fs.exists(tmpDir);
        if (exists) {
            await fs.rmrf(tmpDir);
        }
    });
};
// Re-exec node with NODE_V8_COVERAGE + source maps enabled, run this file as the
// test suite, then generate the coverage report once the child exits (V8 flushes
// coverage at process exit). The parent must be a plain `node` process — re-execing
// `node --test` from within a `node --test` process triggers Node's recursion guard.
// This is why `--coverage` works when invoked as `node node-test-runner.js --coverage`
// but Node consumes `--coverage` when combined with `node --test`.
const runCoverage = async () => {
    const reportsDir = path.join(cwd, 'coverage');
    const tempDir = path.join(reportsDir, 'tmp');
    await fs.mkdirp(tempDir);
    const env = { ...process.env, NODE_V8_COVERAGE: tempDir };
    env.NODE_OPTIONS = (process.env.NODE_OPTIONS || '')
        .split(' ')
        .filter(Boolean)
        .concat(['--enable-source-maps'])
        .join(' ');
    // Strip --coverage so the child does not re-exec again; keep --test so Node runs
    // this file as the test suite.
    const childArgv = [
        '--test',
        fileURLToPath(import.meta.url),
        ...process.argv.slice(2).filter(a => a !== '--coverage'),
    ];
    const child = cli.spawn(process.execPath, childArgv, { env });
    child.ref();
    let code = 0;
    await new Promise(resolve => {
        child.on('exit', c => {
            code = c ?? 1;
            resolve();
        });
        child.on('error', err => {
            log.error(is.error(err) ? err : new Error(String(err)));
            code = 1;
            resolve();
        });
    });
    try {
        await stats.coverage({
            tempDir,
            cwd,
            include: ['src'],
            exclude: ['test', '**/*.d.ts'],
            extensions: ['.js', '.mjs', '.ts', '.svelte'],
            all: true,
            excludeAfterRemap: true,
        });
    }
    catch (err) {
        log.error(is.error(err) ? err : new Error(String(err)));
    }
    process.exitCode = code;
};
const main = async () => {
    try {
        await maybeInjectMagic();
    }
    catch (e) {
        console.error(e);
        process.exit(1);
    }
    // Install the tracked timer wrappers + DOM globals before any test file
    // imports (parity with the unit runner's importFileInWorker): the
    // per-test timer scopes below can then sweep leaked timers, and the
    // svelte mount path keeps the tracked globals (hasTrackedTimerGlobals).
    // By default this builds the happy-dom window eagerly (.plans/COMPONENTS.md,
    // P3); MAGIC_TEST_LAZY_DOM=1 defers the build to first DOM access.
    const { armDomLazy } = await import('../lib/dom/index.js');
    armDomLazy();
    await scanDir(testDir);
    discoveredFiles.sort();
    await processHookFiles();
    await registerTests();
};
export { discoveredFiles };
export default main;
// Only run the unit runner and install global handlers when executed
// directly (node dist/bin/unit.js). Importing this module (e.g. from tests)
// must not kick off the run or register process-level handlers.
// fs.realpath resolves symlinks so the check works when the bin is invoked
// via a symlinked node_modules (e.g. pnpm, npm workspaces).
const isMain = process.argv[1] && (await fs.realpath(process.argv[1])) === fileURLToPath(import.meta.url);
if (isMain) {
    try {
        // --coverage self-hosts the coverage pipeline: re-exec `node --test` with
        // NODE_V8_COVERAGE set, then generate the report after the child exits.
        // Node's --test mode consumes `--coverage` before it reaches process.argv,
        // so use `node node-test-runner.js --coverage` (plain node) for direct runs,
        // or `t --native` (= npm run test:native) which orchestrates coverage itself.
        if (process.argv.includes('--coverage')) {
            await runCoverage();
        }
        else {
            await main();
        }
    }
    catch (e) {
        console.error(e);
        process.exit(1);
    }
}
//# sourceMappingURL=node-test-runner.js.map
#!/usr/bin/env node
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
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
import(__rewriteRelativeImportExtension(path.join(__dirname, 'lib/registerLoader.js')));
import { describe, before, after, it } from 'node:test';
import cli from '@magic/cli';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR } from '../constants.js';
import { isBeforeAllFile, isAfterAllFile, beforeAllFileNames, afterAllFileNames, } from '../lib/hookFiles.js';
import { stats } from '../lib/index.js';
import { evaluateTestResult } from '../run/lib/index.js';
import { maybeInjectMagic } from './lib/index.js';
const cwd = process.cwd();
const testDir = path.join(cwd, 'test');
const EXCLUDED_DIRS = ['node_modules', '.tmp', '.git'];
const INCLUDED_EXTENSIONS = ['.js', '.ts', '.mjs'];
const discoveredFiles = [];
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
        console.error(`  ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (allowPartial) {
        return;
    }
    describe('collection', () => {
        for (const { file, error } of collectionErrors) {
            it(`failed to load ${file}`, () => {
                throw error instanceof Error ? error : new Error(String(error));
            });
        }
    });
};
// Collect all beforeAll and afterAll hooks with their filenames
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
            if (mod && is.function(mod.default)) {
                beforeAllHooks.push({
                    file: fileName,
                    fn: mod.default,
                });
            }
            discoveredFiles.splice(discoveredFiles.indexOf(filePath), 1);
        }
        // Check if this is an afterAll variant (case-sensitive matching)
        else if (isAfterAllFile(fileName)) {
            const mod = await extractExport(filePath);
            if (mod && is.function(mod.default)) {
                afterAllHooks.push({
                    file: fileName,
                    fn: mod.default,
                });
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
export const convertTest = async (testObj, filePath, index) => {
    const testName = getTestName(testObj, filePath, index);
    const testFn = async () => {
        let fn = testObj.fn;
        const fnExists = 'fn' in testObj && !is.undefined(testObj.fn);
        if (!fnExists && 'is' in testObj) {
            fn = () => testObj.is;
        }
        let result;
        if (!fnExists) {
            result = undefined;
        }
        else if (testObj.component) {
            const { mount } = await import(__rewriteRelativeImportExtension(path.join(__dirname, '..', 'lib', 'svelte', 'mount.js')));
            let componentFile, componentProps;
            if (is.string(testObj.component)) {
                componentFile = String(testObj.component);
                componentProps = testObj.props || {};
            }
            else if (is.array(testObj.component)) {
                componentFile = testObj.component[0];
                componentProps = testObj.component[1] || {};
            }
            const { target, component, unmount, css } = await mount(componentFile, {
                props: componentProps,
            });
            try {
                if (is.function(fn)) {
                    result = await fn({ target, component, unmount, css });
                }
            }
            finally {
                await unmount();
            }
        }
        else if (is.promise(fn)) {
            result = await fn;
        }
        else if (is.function(fn)) {
            result = await fn({});
        }
        else {
            result = fn;
        }
        const hasExpect = 'expect' in testObj;
        const expect = hasExpect ? testObj.expect : true;
        // Use the shared evaluator so semantics stay in sync with the main runner
        const evalResult = await evaluateTestResult(result, expect);
        if (!evalResult.pass) {
            throw new Error(`Expected: ${JSON.stringify(expect)}\nGot: ${JSON.stringify(result)}`);
        }
    };
    return {
        name: testName,
        fn: testFn,
        before: testObj.before,
        after: testObj.after,
    };
};
export const convertSuite = async (tests, filePath) => {
    if (!tests) {
        return [];
    }
    if (is.function(tests)) {
        const result = await tests({});
        if (result) {
            return convertSuite(result, filePath);
        }
        return [];
    }
    if (is.array(tests)) {
        const converted = [];
        for (let i = 0; i < tests.length; i++) {
            const testObj = tests[i];
            if (testObj && is.object(testObj)) {
                const convertedTest = await convertTest(testObj, filePath, i);
                if (convertedTest) {
                    converted.push(convertedTest);
                }
            }
        }
        return converted;
    }
    if (is.objectNative(tests)) {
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
                const result = await value();
                if (is.array(result)) {
                    const arrTests = await convertSuite(result, filePath);
                    converted.push(...arrTests);
                }
            }
            else if (is.array(value)) {
                const arrTests = await convertSuite(value, filePath);
                converted.push(...arrTests);
            }
            else if (is.objectNative(value)) {
                const objTests = await convertSuite(value, filePath);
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
    if (mod.default) {
        const suiteName = fileName.replace(/\.(js|ts|mjs)$/, '');
        const tests = await convertSuite(mod.default, filePath);
        if (tests.length > 0) {
            suites.push({ name: suiteName, tests, hooks: mod.default });
        }
    }
    const namedExports = Object.keys(mod).filter(k => k !== 'default');
    for (const exportName of namedExports) {
        const exportValue = mod[exportName];
        const tests = await convertSuite(exportValue, filePath);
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
const registerTests = async () => {
    const allSuites = [];
    for (const filePath of discoveredFiles) {
        const suites = await processFile(filePath);
        allSuites.push(...suites);
    }
    // Import errors are only known once every file has been imported, so the
    // report has to come after the loop above (and before the suites are
    // registered, so the failures show up first in the output).
    registerCollectionErrors();
    // Run all beforeAll hooks in the defined order AFTER suites are collected
    // (matching t.ts/run.ts behavior - beforeAll runs once after all test files are loaded)
    for (const fileName of beforeAllFileNames) {
        const hook = beforeAllHooks.find(h => h.file === fileName);
        if (hook) {
            const result = await hook.fn();
            if (is.function(result)) {
                beforeAllCleanup.push(result);
            }
        }
    }
    for (const suite of allSuites) {
        const hooks = suite.hooks;
        describe(suite.name, () => {
            let beforeAllCleanup = null;
            if (hooks.beforeAll && is.function(hooks.beforeAll)) {
                before(async () => {
                    const result = await hooks.beforeAll(allSuites);
                    if (result && is.function(result)) {
                        beforeAllCleanup = result;
                    }
                    return undefined;
                });
            }
            if (hooks.beforeAll && is.function(hooks.beforeAll)) {
                after(async () => {
                    if (beforeAllCleanup && is.function(beforeAllCleanup)) {
                        await beforeAllCleanup();
                    }
                });
            }
            if (hooks.afterAll && is.function(hooks.afterAll)) {
                after(async () => {
                    await hooks.afterAll(allSuites);
                });
            }
            for (const testObj of suite.tests) {
                it(testObj.name, async () => {
                    let testAfter;
                    if (testObj.before && (is.function(testObj.before) || is.promise(testObj.before))) {
                        const result = is.function(testObj.before)
                            ? await testObj.before(testObj)
                            : await testObj.before;
                        if (is.function(result)) {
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
        });
    }
    after(async () => {
        // 1. Run all afterAll hooks in order
        for (const fileName of afterAllFileNames) {
            const hook = afterAllHooks.find(h => h.file === fileName);
            if (hook) {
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
            log.error(err);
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
        log.error(err);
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
import path from 'node:path';
import is from '@magic/types';
import { collectDtsFiles } from './collectDtsFiles.js';
import { checkDtsFile, summarizeErrors } from './typeCheckDts.js';
/**
 * Suite key prefix for the virtual .d.ts test suites.
 *
 * The key is a path-like string with a leading slash (e.g. `/__dts__/src/app.d.ts`)
 * so it matches the convention of file-based suite keys (e.g. `/spec.ts`).
 * Every test in a d.ts suite shares the suite key, exactly like the tests of a
 * normal file suite share the file path - this is what makes the runner's final
 * failure summary (`* fail:` block, keyed on `test.key === suite.name`) print
 * the per-test detail for these virtual suites.
 */
export const DTS_SUITE_PREFIX = '/__dts__/';
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');
/**
 * Run the type check for every collected .d.ts file up front (one in-memory
 * TypeScript program per file, checked one at a time). Doing this at
 * collection time - rather than lazily inside the test functions - means:
 *
 * - the specific diagnostics are known before the run starts, so they can be
 *   baked into each test's `info`. The final summary is the only place failure
 *   detail is reliably printed (mid-run `console.error` is swapped to a no-op
 *   by other tests, which would otherwise swallow the runtime error log);
 * - the test functions themselves become trivial (read a precomputed verdict
 *   and throw/return), so they never touch the compiler at execution time and
 *   cannot hit a per-test timeout on the multi-second program build.
 *
 * Files are checked sequentially with an event-loop yield in between:
 * checkDtsFile's heavy part (TypeScript program build + semantic diagnostics)
 * is synchronous. With Promise.all, every file's read resolves first and all
 * continuations then run back to back in one microtask flush - the event
 * loop never runs in between, which starves signal dispatch (Ctrl+C hangs
 * for minutes on large .d.ts sets), timers, and all other I/O. A
 * setImmediate per file bounds the worst-case signal latency to a single
 * file's check time.
 */
const checkAll = async (files, root) => {
    const results = [];
    for (const file of files) {
        try {
            const result = await checkDtsFile(file, root);
            results.push({ file, ok: true, result });
        }
        catch (error) {
            results.push({ file, ok: false, error });
        }
        await new Promise(resolve => setImmediate(resolve));
    }
    return results;
};
const checkErrorMessage = (error, relFile) => `d.ts check could not run for ${relFile}: ${is.instance(error, Error) ? error.message : String(error)}`;
/**
 * Build the full set of virtual .d.ts test suites for a project.
 *
 * Each .d.ts file becomes one virtual suite:
 * - a `file compiles` test (the declaration file is valid TypeScript)
 * - one test per declared symbol (interfaces, types, classes, enums,
 *   functions, values, ambient modules, globals)
 *
 * A failing test throws a message that names the declaration and the exact
 * TypeScript diagnostic(s), and carries the same message in its `info` so the
 * failure is still visible in the final summary.
 *
 * IMPORTANT: the test functions must stay free of source-level literals that
 * the suite heuristics pattern-match on (`globalThis`, `window`, `self`,
 * `process.env`, `fs.xxx('...')`) - otherwise the runner would route these
 * tests to workers, which re-import test files from disk and cannot see
 * virtual suites. All compiler work happens in `checkAll` (imported, and run
 * at collection time), never inside the test functions.
 *
 * `excludes` are CLI --exclude glob patterns: matching declaration files
 * (or everything below a matching directory) are not collected or checked.
 *
 * Returns the virtual suites plus the per-file verdicts (`results`): a file
 * passes when it compiles AND every declared symbol checks. The runners
 * persist the verdicts via writeDtsCoverageResults so the coverage report can
 * count declaration files as covered (see lib/dts/coverageResults.ts).
 */
export const buildDtsTestSuites = async (root, excludes = []) => {
    const files = await collectDtsFiles(root, excludes);
    const checks = await checkAll(files, root);
    const suites = {};
    const results = [];
    for (const check of checks) {
        const relFile = rel(root, check.file);
        const suiteKey = `${DTS_SUITE_PREFIX}${relFile}`;
        const tests = [];
        if (check.ok) {
            const r = check.result;
            results.push({
                file: check.file,
                pass: r.filePass && r.symbols.every(sr => sr.pass),
            });
            const fileError = r.filePass
                ? ''
                : `declaration file has type errors (${relFile}): ${summarizeErrors(r.fileErrors)}`;
            tests.push({
                name: 'file compiles',
                key: suiteKey,
                info: r.filePass ? `${relFile} is valid TypeScript` : fileError,
                fn: async () => {
                    if (!r.filePass) {
                        throw new Error(fileError);
                    }
                    return true;
                },
                expect: true,
            });
            for (const sr of r.symbols) {
                const sym = sr.symbol;
                const error = sr.pass
                    ? ''
                    : `type check failed for ${sym.displayName}: ${summarizeErrors(sr.errors)}`;
                tests.push({
                    name: sym.displayName,
                    key: suiteKey,
                    info: sr.pass ? `${sym.info} (${relFile})` : `${error} (${relFile})`,
                    fn: async () => {
                        if (!sr.pass) {
                            throw new Error(error);
                        }
                        return true;
                    },
                    expect: true,
                });
            }
        }
        else {
            const message = checkErrorMessage(check.error, relFile);
            results.push({ file: check.file, pass: false });
            tests.push({
                name: 'file compiles',
                key: suiteKey,
                info: message,
                fn: async () => {
                    throw new Error(message);
                },
                expect: true,
            });
        }
        suites[suiteKey] = tests;
    }
    return { suites, results };
};
//# sourceMappingURL=buildDtsTests.js.map
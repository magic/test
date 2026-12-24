import path from 'node:path';
import log from '@magic/log';
import is from '@magic/types';
import { env } from '../env.js';
import { getDuration } from '../getDuration.js';
import { Store } from '../store.js';
import { stringify } from '../stringify.js';
import { isDetailedTestResult } from './isDetailedTestResult.js';
import { printPercent } from './printPercent.js';
import { RESULTS_FILE_ENV, writeRunSummary } from './resultsFile.js';
const SLOW_TEST_THRESHOLD_MS = 500;
const SLOW_TEST_REPORT_COUNT = 20;
const collectSlowTests = (suites) => {
    const slow = [];
    const walk = (item) => {
        if (!is.objectNative(item)) {
            return;
        }
        if (is.arr(item.tests)) {
            for (const t of item.tests) {
                walk(t);
            }
            return;
        }
        const test = item;
        if (isDetailedTestResult(test) &&
            is.number(test.duration) &&
            test.duration >= SLOW_TEST_THRESHOLD_MS) {
            slow.push({
                name: test.name,
                key: test.key,
                duration: test.duration,
                info: test.info,
            });
        }
    };
    for (const suite of suites) {
        walk(suite);
    }
    slow.sort((a, b) => b.duration - a.duration);
    return slow.slice(0, SLOW_TEST_REPORT_COUNT);
};
const formatDuration = (ms) => {
    if (ms >= 1000) {
        return `${(ms / 1000).toFixed(2)}s`;
    }
    return `${ms.toFixed(0)}ms`;
};
/**
 * Print the per-test lines of a suite: verbose pass lines, and detailed
 * fail lines (executed/got/wanted/info). Shared by printSuite and info.
 */
const printTestLines = (tests, suiteName, useLogging) => {
    tests.forEach(test => {
        if (!isDetailedTestResult(test)) {
            return;
        }
        const { pass, result, expString, key, msg, info } = test;
        // Object-style suites store nested results under dotted keys
        // (`/file.ts.suiteName`) — let the suite's own nested keys through,
        // nothing foreign. Suite names are file paths with extensions; nested
        // keys are only ever produced by prefixing the suite name with `.`.
        if (key !== suiteName && !key.startsWith(`${suiteName}.`)) {
            return;
        }
        if (pass) {
            if (env.isVerbose()) {
                log.info(log.color('green', '* pass:'), 'got', result, 'expected', expString);
            }
        }
        else {
            const basename = path.basename(key);
            const dirname = path.dirname(key).replace('.', '/');
            const cleanKey = `${dirname}/${basename}`;
            if (useLogging) {
                log(log.color('red', '* fail:'), cleanKey, `executed: "${msg.toString().slice(0, 40).concat('...')}"\n`, `got: "${JSON.stringify(stringify(result), null, 2)}"\n`, `wanted: "${JSON.stringify(stringify(expString), null, 2)}"\n`, info ? `info: ${log.paint('grey', info)}\n` : '');
            }
        }
    });
};
/**
 * Prints a single suite's test results (header, individual test lines, separator, summary line with duration)
 * @param suite The suite to print
 * @param results The test results store
 * @param useLogging Whether to log output (for results file mode)
 */
export const printSuite = (suite, results, useLogging = true) => {
    const { tests, duration, name } = suite;
    if (!tests) {
        return;
    }
    const result = results[name] || { all: 0, pass: 0 };
    const { pass, all } = result;
    const passPercent = all > 0 ? (pass / all) * 100 : 0;
    const percentage = all > 0 ? (pass / all) * 100 : 0;
    if (env.isVerbose() || percentage < 100) {
        log.info('\n');
        log.info(`--- ${name}, Pass: ${pass}/${all} ${printPercent(percentage)}% ${duration}`);
        log.info('');
    }
    printTestLines(tests, name, useLogging);
    if (env.isVerbose() || percentage < 100) {
        log.info('--------------------------');
    }
    // Summary line: printed for suites with results (matches original info() behavior).
    // --failed-only suppresses the line for fully passing suites.
    if (useLogging && all > 0 && (!env.isFailedOnly() || passPercent < 100)) {
        const logOutput = `${name} => Pass: ${pass}/${all} ${printPercent(passPercent)}% ${duration}`;
        if (passPercent === 100) {
            log.info(logOutput);
        }
        else {
            log.warn(logOutput);
        }
    }
};
/**
 * Slow-test report: helps identify performance bottlenecks. Only shown when
 * --slow/--timing/-s is provided. Exported so the runner (run.ts) can call it
 * once at the end of a run — `info()` is not on the runner's path (it prints
 * per-suite via printSuite), and the report must never depend on who prints.
 *
 * Failures ARE included: a test that timed out or threw is usually the slowest
 * thing in the run, and runTestCore stamps `duration` on every result it
 * returns (pass or fail), so collectSlowTests sees them.
 */
export const printSlowTests = (suites, all) => {
    if (!env.isTimingEnabled()) {
        return;
    }
    const slowTests = collectSlowTests(suites);
    if (slowTests.length === 0) {
        return;
    }
    const maxDur = slowTests[0].duration;
    const thresholdLabel = formatDuration(SLOW_TEST_THRESHOLD_MS);
    const maxLabel = formatDuration(maxDur);
    const c = {
        reset: '\x1b[0m',
        dim: '\x1b[2m',
        yellow: '\x1b[33m',
        magenta: '\x1b[35m',
        red: '\x1b[31m',
        bold: '\x1b[1m',
    };
    console.log('\n' + c.bold + '═'.repeat(70) + c.reset);
    console.log(c.bold + `  Slowest Tests (≥ ${thresholdLabel})` + c.reset);
    console.log(c.bold + '═'.repeat(70) + c.reset + '\n');
    for (const t of slowTests) {
        let color = c.yellow;
        if (t.duration > 2000) {
            color = c.magenta;
        }
        if (t.duration > 5000) {
            color = c.red;
        }
        // name and key are both the suite/file (tests in a file share a key),
        // so show the key; the `info` field is what identifies the individual
        // test within the file.
        const label = t.key || t.name;
        console.log(`  ${color}${formatDuration(t.duration).padStart(8)}${c.reset}  ${label}`);
        if (t.info && t.info !== label) {
            console.log(`  ${c.dim}         ${t.info}${c.reset}`);
        }
    }
    console.log();
    console.log(`  ${c.dim}Showing ${slowTests.length} slowest of ${all} tests. Max: ${maxLabel}${c.reset}`);
    console.log(c.bold + '═'.repeat(70) + c.reset + '\n');
};
/**
 * Prints test results for a package and its suites.
 */
export const info = async (suites, store, useLogging = true) => {
    const results = store.get('results');
    if (!results) {
        return true;
    }
    suites.forEach(suite => {
        if (!suite) {
            return;
        }
        const { tests, duration, name } = suite;
        if (!tests) {
            return;
        }
        const result = results[name] || { all: 0, pass: 0 };
        const { pass, all } = result;
        const percentage = all > 0 ? (pass / all) * 100 : 0;
        if (useLogging && (env.isVerbose() || percentage < 100)) {
            log.info('\n');
            log.info(`--- ${name}, Pass: ${pass}/${all} ${printPercent(percentage)}% ${duration}`);
            log.info('');
        }
        printTestLines(tests, name, useLogging);
        if (useLogging && (env.isVerbose() || percentage < 100)) {
            log.info('--------------------------');
        }
    });
    suites.forEach(suite => {
        if (!suite) {
            return;
        }
        const { name } = suite;
        if (name === undefined) {
            return;
        }
        const { pass, all } = results[name] || { pass: 0, all: 0 };
        const passPercent = all > 0 ? (pass / all) * 100 : 0;
        if (useLogging && all > 0 && (!env.isFailedOnly() || passPercent < 100)) {
            const logOutput = `${name} => Pass: ${pass}/${all} ${printPercent(passPercent)}%`;
            if (passPercent === 100) {
                log.info(logOutput);
            }
            else {
                log.warn(logOutput);
            }
        }
    });
    const result = results.__PACKAGE_ROOT__ || { pass: 0, all: 0 };
    const { pass, all } = result;
    const duration = getDuration(store);
    const totalDuration = getDuration(store, 'globalStartTime');
    const percentage = all > 0 ? printPercent((pass / all) * 100) : printPercent(0);
    const resultsFile = process.env[RESULTS_FILE_ENV];
    if (useLogging && all > 0) {
        if (is.string(resultsFile) && resultsFile) {
            // The parent (t.ts) prints the run summary after the coverage report;
            // hand it the numbers instead of printing them here. A failed write
            // must not break the run — the parent then just skips the summary.
            try {
                await writeRunSummary(resultsFile, { all, pass, duration, totalDuration });
            }
            catch (err) {
                log.warn('could not write run summary file:', err);
            }
        }
        else if (totalDuration && totalDuration !== duration) {
            // Show total time if it differs from test execution time (indicates discovery overhead)
            log(`\nRan ${all} tests in ${duration}. Passed ${pass}/${all} ${percentage}%`);
            log(`Total time (including discovery): ${totalDuration}\n`);
        }
        else {
            log(`Ran ${all} tests in ${duration}. Passed ${pass}/${all} ${percentage}%\n`);
        }
    }
    printSlowTests(suites, all);
    return pass === all;
};
//# sourceMappingURL=info.js.map
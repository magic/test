import type { Suite, TestResults } from '../../types.js';
import { Store } from '../store.js';
/**
 * Prints a single suite's test results (header, individual test lines, separator, summary line with duration)
 * @param suite The suite to print
 * @param results The test results store
 * @param useLogging Whether to log output (for results file mode)
 */
export declare const printSuite: (suite: Suite, results: TestResults, useLogging?: boolean) => void;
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
export declare const printSlowTests: (suites: Suite[], all: number) => void;
/**
 * Prints test results for a package and its suites.
 */
export declare const info: (suites: Suite[], store: Store, useLogging?: boolean) => Promise<boolean>;

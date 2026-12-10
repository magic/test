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
 * Prints test results for a package and its suites.
 */
export declare const info: (suites: Suite[], store: Store, useLogging?: boolean) => Promise<boolean>;

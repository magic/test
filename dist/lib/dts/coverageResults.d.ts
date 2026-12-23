/**
 * Persists the per-file .d.ts type-check verdicts so the parent process
 * (t.ts -> stats.coverage) can count declaration files as covered.
 *
 * Declaration files are never executed, so V8 coverage can never report
 * anything for them. The type-check suites (lib/dts) ARE their coverage:
 * a file whose suite passes (file compiles + every declared symbol checks)
 * is reported as fully covered, a failing (or unchecked) file as 0%.
 *
 * The child (unit.js / node-test-runner.js) writes the verdicts to the JSON
 * file named by DTS_COVERAGE_FILE_ENV; t.ts points that env at its coverage
 * temp dir (which it wipes before every run, so stale verdicts cannot leak
 * between runs) and the coverage report merges them back in.
 */
import type { FileCoverage } from '../coverage/types.js';
/** env var holding the path the child writes the d.ts verdicts to */
export declare const DTS_COVERAGE_FILE_ENV = "MAGIC_TEST_DTS_COVERAGE_FILE";
/** one checked declaration file and whether its type-check suite passed */
export interface DtsCoverageEntry {
    /** absolute path of the .d.ts file */
    file: string;
    /** true when the file compiles AND every declared symbol checks */
    pass: boolean;
}
/**
 * Writes the verdicts to the file named by DTS_COVERAGE_FILE_ENV.
 * No-op when the env is unset (a bare `unit.js` run without the t.ts parent)
 * or when there is nothing to report. Never throws: coverage reporting must
 * not break a test run.
 */
export declare const writeDtsCoverageResults: (entries: DtsCoverageEntry[]) => Promise<void>;
/**
 * Reads verdicts back. Tolerant by design: a missing, unreadable, truncated
 * or malformed file yields an empty list (the run simply reports no d.ts
 * coverage instead of failing).
 */
export declare const readDtsCoverageResults: (file: string) => Promise<DtsCoverageEntry[]>;
/**
 * Builds a synthetic FileCoverage for one declaration file.
 *
 * One statement per source line, hit (pass) or not (fail). That gives the
 * text report honest per-line numbers: a checked file renders 100% with no
 * uncovered lines, a failed one renders 0% with its full line range listed.
 * Branch/function metrics stay empty (a .d.ts has neither at runtime); the
 * istanbul summarizer reports empty metrics as 100%, which is the truth here
 * - there is nothing to execute in a declaration file.
 */
export declare const dtsFileCoverage: (file: string, pass: boolean, lineCount: number) => FileCoverage;
/** number of source lines in a file's content (trailing newline not counted) */
export declare const countLines: (source: string) => number;

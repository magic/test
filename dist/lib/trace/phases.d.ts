/**
 * Phase timestamps for attributing the wall−reported gap (PERF.md §4.4).
 *
 * `performance.now()` is relative to process start (timeOrigin), so marks
 * recorded in different modules of the SAME process form one timeline —
 * registerLoader.ts (loader chain + DOM arm), unit.ts (prepare → collection
 * → prewarm → execution → teardown) and t.ts (coverage) each mark their
 * phases and the process prints the table at the end.
 *
 * Enabled with MAGIC_TEST_PHASES=1 (NOT MAGIC_TEST_TIMING — that env var is
 * the `-s`/`--slow` slow-test report flag; PERF.md proposed reusing it, which
 * would have coupled the two reports). Output goes to STDERR so stdout stays
 * parseable by bench-run and friends. Zero dependencies: registerLoader.ts
 * imports this on EVERY thread, so it must never pull anything in.
 *
 * Marks are per-process; worker threads mark their own (invisible unless a
 * worker prints — they don't; the table is a main-process/CLI tool).
 */
/** Record a phase mark (first writer wins; marks are cheap Map sets). */
export declare const markPhase: (name: string) => void;
/** True when the phase report is enabled (read at print time, not import). */
export declare const isPhasesEnabled: () => boolean;
/**
 * Print the phase table to stderr: absolute ms since process start plus the
 * delta since the previous mark. No-op unless MAGIC_TEST_PHASES=1.
 */
export declare const printPhases: (label?: string) => void;
/** Test hook: drop all marks (fresh timeline). */
export declare const resetPhases: () => void;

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
const marks = new Map();
/** Record a phase mark (first writer wins; marks are cheap Map sets). */
export const markPhase = (name) => {
    if (!marks.has(name)) {
        marks.set(name, performance.now());
    }
};
/** True when the phase report is enabled (read at print time, not import). */
export const isPhasesEnabled = () => process.env.MAGIC_TEST_PHASES === '1';
/**
 * Print the phase table to stderr: absolute ms since process start plus the
 * delta since the previous mark. No-op unless MAGIC_TEST_PHASES=1.
 */
export const printPhases = (label = 'phases') => {
    if (!isPhasesEnabled() || marks.size === 0) {
        return;
    }
    // Sort by mark time: registration order can differ from execution order
    // across modules (registerLoader marks before unit.ts body runs).
    const ordered = [...marks.entries()].sort((a, b) => a[1] - b[1]);
    const lines = [`[${label} phases]`];
    let prev = 0;
    for (const [name, t] of ordered) {
        lines.push(`  ${name.padEnd(24)} ${t.toFixed(0).padStart(7)}ms  (+${(t - prev).toFixed(0)}ms)`);
        prev = t;
    }
    process.stderr.write(lines.join('\n') + '\n');
};
/** Test hook: drop all marks (fresh timeline). */
export const resetPhases = () => {
    marks.clear();
};
//# sourceMappingURL=phases.js.map
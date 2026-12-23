#!/usr/bin/env node
export interface BuildUnitCommandProps {
    isProd: boolean;
    cwd: string;
    name: string;
    include: string[];
    exclude: string[] | null;
    /** run via `node --test node-test-runner.js` instead of `node unit.js` */
    native?: boolean;
}
/**
 * Normalize + validate --filter paths against cwd. Throws on the first
 * invalid path (the CLI logs the message and exits 1).
 *
 * - resolves relative paths against cwd (absolute paths pass through)
 * - paths must exist and live inside {cwd}/test
 * - file paths must be .ts/.js/.mjs (not .d.ts)
 */
export declare const normalizeFilterPaths: (values: string[], cwd: string) => Promise<string[]>;
/** coverage runtime options, applied by t.ts around the unit.js child */
export interface CoverageRuntimeOptions {
    /** directory V8 coverage data is written to (NODE_V8_COVERAGE) */
    tempDir: string;
    /** reports output directory */
    reportsDir: string;
    include: string[];
    exclude: string[];
    extensions: string[];
    all: boolean;
    excludeAfterRemap: boolean;
    /** JSON file the child writes the per-file .d.ts type-check verdicts to */
    dtsResultsFile: string;
}
export interface UnitCommand {
    cmd: string;
    argv: string[];
    coverage: CoverageRuntimeOptions | null;
}
/**
 * Effective CPU nice value for the unit.js child process: --nice flag /
 * MAGIC_TEST_NICE env, else 10. POSIX only - Node has no priority API and
 * Windows has no `nice` binary, so there the value is ignored (see
 * wrapWithNice).
 */
export declare const getEffectiveNice: () => number;
/**
 * Whether the suite should yield CPU to other work: when the machine is
 * already busy (1-min load average above half the core count) the test run
 * is wrapped in `nice` so the user's own work stays responsive; on an idle
 * machine it runs at full speed.
 *
 * `cores` must be the EFFECTIVE (container-aware) count: inside a container
 * os.availableParallelism() reports the host's cores, which makes an idle
 * 1-CPU container look like a 32-core machine.
 */
export declare const shouldYieldCpu: (load1: number, cores: number) => boolean;
/**
 * Whether wall-clock budgets should be raised for this machine.
 *
 * Three independent reasons, any of which is enough:
 *  - the host is loaded (load1 > cores / 2),
 *  - the machine is a small container (stock 30 s budgets are sized for a
 *    workstation; a cold `npm ci` on 1 CPU blows them routinely),
 *  - the container is measurably stalled right now (PSI / CFS throttling /
 *    anon memory - signals that stay meaningful on CI, where the host load
 *    average does not).
 * Pure helper, exported for testing.
 */
export declare const isStarved: (input: {
    load1: number;
    cores: number;
    effectiveCpus?: number;
    pressureHot?: boolean;
}) => boolean;
/** Per-file discovery/import budget: stock 30 s → 120 s when starved. */
export declare const discoveryTimeoutMs: (load1: number, cores: number, envValue?: string, effectiveCpus?: number, pressureHot?: boolean) => string | undefined;
/** Per-test budget: stock 30 s → 300 s when starved. */
export declare const testTimeoutMs: (load1: number, cores: number, envValue?: string, effectiveCpus?: number, pressureHot?: boolean) => string | undefined;
/** Worker round-trip backstop: stock 120 s → 600 s when starved (a batch of
 * starved tests may legitimately outlast the per-test budget). */
export declare const workerTimeoutMs: (load1: number, cores: number, envValue?: string, effectiveCpus?: number, pressureHot?: boolean) => string | undefined;
/**
 * Wrap the runner command in `nice -n <value>` on POSIX so the whole test
 * process tree (main thread, worker threads, tsc type-checks, prewarm) runs
 * below user work and the machine stays responsive. No-op for value 0 and
 * on Windows. Pure helper, exported for testing.
 */
export declare const wrapWithNice: (command: UnitCommand, nice: number) => UnitCommand;
/**
 * Build the child command for the unit.js runner:
 *   prod:     node unit.js (no coverage)
 *   coverage: node unit.js, with t.ts setting NODE_V8_COVERAGE and running
 *             the local coverage report (src/lib/coverage) after exit.
 *
 * Pure helper, exported for testing.
 */
export declare const buildUnitCommand: ({ isProd, cwd, name, include, exclude, native, }: BuildUnitCommandProps) => UnitCommand;
declare const run: () => Promise<void>;
declare const _default: {
    run: typeof run;
    buildUnitCommand: typeof buildUnitCommand;
};
export default _default;

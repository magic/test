/**
 * Worker-execution trace (OPEN_ISSUES §6 "worker-profile blind spot").
 *
 * Isolation workers `.terminate()` after every round-trip, so `--cpu-prof`
 * never flushes their profiles — the ~5s execution phase was invisible to
 * the profiler (main thread 96.9% idle, profiles=1). This is the ruler
 * instead of a profiler: with MAGIC_TEST_WORKER_TRACE=1 every worker
 * round-trip in the runner process is counted and timed (spawn → settle),
 * and a summary prints to stderr at the end of the run.
 *
 * It answers the question the micros raised (worker-roundtrip single=181ms
 * vs batch-4=184ms): how many round-trips does a full run make, single vs
 * batch, what does the per-op cost distribution look like, and how many
 * spawns/terminations/timeouts happen.
 *
 * Zero overhead when the env var is unset (every hook short-circuits).
 */
export type WorkerTraceOutcome = 'ok' | 'error' | 'timeout';
export interface WorkerTraceOp {
    /** single-test round-trip vs multi-test batch round-trip */
    kind: 'single' | 'batch';
    /** spawn → settle wall time in ms */
    ms: number;
    /** tests this round-trip carried (1 for single, N for batch) */
    tests: number;
    outcome: WorkerTraceOutcome;
    /**
     * Worker-side phase timings (setup/beforeAll/prewarm/run/cleanup, ms) when
     * the worker reported them. (main ms − Σ phases) = worker bootstrap + IPC.
     */
    phases?: Record<string, number>;
}
/** @internal — called inside the isolation worker to time a phase */
export declare const workerTracePhase: (name: string, ms: number) => void;
/**
 * @internal — post the collected phases to the parent (no-op when disabled
 * or empty). MUST run before the result message: the parent's message
 * handler treats a `{__mtWorkerPhases}`-shaped message as a phase report and
 * waits for the result. `__mtBootAt` carries the ABSOLUTE performance.now()
 * of the worker's first module evaluation — same time base across threads,
 * so the parent can derive spawn→first-import (thread creation + isolate +
 * module fetch), which no in-worker timer can see.
 */
export declare const postWorkerPhases: (post: (message: unknown) => void) => void;
interface WorkerPhasesReport {
    phases?: Record<string, number>;
    /** absolute performance.now() of the worker's first module evaluation */
    bootAt?: number;
}
/** @internal — parent records a worker's phase report (keyed by worker) */
export declare const recordWorkerPhases: (worker: object, phases: Record<string, number> | undefined, bootAt?: number) => void;
/** @internal — parent consumes a worker's phase report (one-shot) */
export declare const takeWorkerPhases: (worker: object) => WorkerPhasesReport | undefined;
/**
 * Merge the worker's phases with the parent-derived spawn→first-import gap
 * (thread creation + isolate + module fetch — invisible to in-worker
 * timers). performance.now() shares its time base across threads, so
 * `bootAt - started` is exactly that gap.
 */
export declare const mergeSpawnToBoot: (report: WorkerPhasesReport | undefined, started: number) => Record<string, number> | undefined;
/** @internal — count one worker spawn (called from spawnWorker) */
export declare const traceWorkerSpawn: () => void;
/** @internal — count one tracked termination (called from trackTermination) */
export declare const traceWorkerTermination: () => void;
/** @internal — record one settled round-trip (called from execute*InWorker) */
export declare const traceWorkerOp: (op: WorkerTraceOp) => void;
/** @internal test helper — reset all collected state */
export declare const resetWorkerTrace: () => void;
/**
 * Pure formatter (testable without stderr capture). `null` returns '' for
 * the disabled/empty case.
 */
export declare const formatWorkerTrace: (collectedOps: WorkerTraceOp[], spawns: number, terminations: number) => string;
/**
 * Print the run's worker trace to stderr (run end, after termination
 * drain). No-op when disabled or when no round-trips happened.
 */
export declare const printWorkerTraceSummary: () => void;
export {};

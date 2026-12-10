import type { Snapshot, TestResult } from '../../../types.js';
import { Worker } from 'node:worker_threads';
/**
 * Wait up to timeoutMs for all in-flight worker terminations to complete.
 * Resolves true when everything drained, false on timeout (the caller
 * decides — the CLI hard-exits, a library consumer can wait longer).
 * The timeout timer is unref'd: it never keeps the process alive on its own.
 */
export declare const drainIsolationWorkers: (timeoutMs?: number) => Promise<boolean>;
/** Default round-trip backstop: a worker that never posts a result. */
export declare const DEFAULT_WORKER_TIMEOUT_MS = 120000;
/**
 * Resolve the round-trip backstop for ONE call: an explicit `timeoutMs`
 * beats `MAGIC_TEST_WORKER_TIMEOUT_MS`, which beats the default.
 *
 * The per-call argument exists because the env var is process-global: a test
 * that lowers it to exercise the timeout used to hand its 800 ms budget to
 * every other suite spawning workers at the same moment, which failed
 * unrelated isolated tests with "Worker round-trip timed out". Pass the
 * budget instead of mutating the environment.
 */
export declare const resolveWorkerTimeoutMs: (timeoutMs?: number) => number;
/**
 * Run a single test in a worker thread for true isolation.
 */
export declare const executeInWorker: (options: {
    testFileUrl: string;
    testIndex: number;
    testPkg: string;
    testParent: string;
    testName: string;
    suiteSnapshot?: Snapshot;
    /** round-trip backstop for this call (see resolveWorkerTimeoutMs) */
    timeoutMs?: number;
}, activeWorkers: Set<Worker>) => Promise<TestResult>;
/**
 * Run multiple tests in a single worker for better performance.
 */
export declare const executeBatchInWorker: (options: {
    testFileUrl: string;
    testIndices: number[];
    testPkg: string;
    testParent: string;
    testNames: string[];
    suiteSnapshot?: Snapshot;
    /** round-trip backstop for this call (see resolveWorkerTimeoutMs) */
    timeoutMs?: number;
}, activeWorkers: Set<Worker>) => Promise<TestResult[]>;

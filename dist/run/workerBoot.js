/**
 * First import of the isolation worker (src/run/worker.ts): timestamps the
 * moment this module evaluates so the worker trace can separate WORKER
 * BOOTSTRAP (thread start + the module-graph evaluation of lib/index,
 * registerLoader, …) from the in-worker phases (setup/prewarm/run/cleanup).
 *
 * Must stay the FIRST import in worker.ts — its position in the graph is the
 * earliest point a timestamp can be taken from inside the worker.
 */
;
globalThis.__mtWorkerBootMs = performance.now();
export {};
//# sourceMappingURL=workerBoot.js.map
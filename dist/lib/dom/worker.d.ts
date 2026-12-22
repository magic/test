/**
 * Terminate every DOM-shim worker thread on this thread, regardless of which
 * module copy spawned it. Called by the CLI once the run is over: tests are
 * done with their shim workers, and a lingering (or hung) one keeps the
 * event loop ref'd.
 */
export declare const teardownShimWorkers: () => void;
/**
 * Install a `Worker` polyfill on `globalThis` that runs `workerBundlePath`
 * (absolute path to the browser worker bundle, e.g.
 * `require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')`) in a node
 * worker thread for every `new Worker(...)` call. No-op when a `Worker`
 * global already exists.
 */
export declare const initWorkerShim: (workerBundlePath: string) => void;

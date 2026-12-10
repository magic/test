/**
 * Install a `Worker` polyfill on `globalThis` that runs `workerBundlePath`
 * (absolute path to the browser worker bundle, e.g.
 * `require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')`) in a node
 * worker thread for every `new Worker(...)` call. No-op when a `Worker`
 * global already exists.
 */
export declare const initWorkerShim: (workerBundlePath: string) => void;

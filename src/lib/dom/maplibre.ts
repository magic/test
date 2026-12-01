// One-call setup for constructing a real maplibre-gl Map in the DOM test
// environment: a fake WebGL2 context (see initWebGL — happy-dom has no
// WebGL) plus the worker_threads-backed Worker polyfill running the
// project's maplibre-gl worker bundle (see initWorkerShim). Bare globals
// maplibre reads without a `window.` prefix (matchMedia, ImageData,
// devicePixelRatio, ...) come from initGlobals and are always present once
// @magic/test is imported.

import { initWebGL } from './webgl.js'
import { initWorkerShim } from './worker.js'

export interface InitMaplibreOptions {
  /**
   * Absolute path to the maplibre-gl worker bundle, e.g.
   * `require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')`.
   */
  workerBundle: string
}

export const initMaplibre = ({ workerBundle }: InitMaplibreOptions): void => {
  initWebGL()
  initWorkerShim(workerBundle)
}

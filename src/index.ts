import logging from '@magic/log'

export { default as is } from '@magic/types'
export { default as deep } from '@magic/deep'
export { default as fs } from '@magic/fs'
export { default as error } from '@magic/error'

export { has } from './lib/has.js'

export { run } from './run.js'
export { teardownWorkers } from './lib/teardown.js'

import { armDomLazy } from './lib/dom/index.js'

export {
  ERRORS,
  createError,
  curry,
  env,
  http,
  mock,
  promise,
  suiteNeedsIsolation,
  vals,
  version,
  tryCatch,
} from './lib/index.js'

export { initDOM, getDocument, getWindow } from './lib/dom/index.js'
export {
  createFakeWebGL2Context,
  initWebGL,
  initImageBitmap,
  initFakeXR,
  initFakeAudio,
  type FakeAudioOptions,
  freezeRaf,
  unfreezeRaf,
  type FakeGPUObject,
  FAKE_WEBGPU_FEATURES,
  FAKE_WEBGPU_LIMITS,
  createFakeGPUQueue,
  createFakeWebGPUDevice,
  createFakeWebGPUAdapter,
  createFakeWebGPU,
  createFakeGPUCanvasContext,
  getSharedFakeWebGPU,
  initWebGPU,
  initWorkerShim,
  initMaplibre,
  type InitMaplibreOptions,
} from './lib/dom/index.js'

export * from './types.js'

// Auto-arm the DOM for all tests: the happy-dom window is built eagerly on
// import (before any test module runs — see .plans/COMPONENTS.md, P3), so
// HTMLInputElement, File/Blob brands etc. are consistent from the first
// access. MAGIC_TEST_LAZY_DOM=1 restores the deferred build (built on first
// DOM access; plain non-DOM suites then pay zero DOM cost).
armDomLazy()

const { NODE_ENV = 'test' } = process.env
process.env.NODE_ENV = NODE_ENV

export const log = logging

export const isProd = NODE_ENV === 'production'
export const isTest = NODE_ENV === 'test'
export const isDev = NODE_ENV === 'development'

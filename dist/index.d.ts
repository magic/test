export { default as is } from '@magic/types'
export { default as deep } from '@magic/deep'
export { default as fs } from '@magic/fs'
export { default as error } from '@magic/error'
export { has } from './lib/has.js'
export { run } from './run.js'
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
export declare const log: import('@magic/log').Log
export declare const isProd: boolean
export declare const isTest: boolean
export declare const isDev: boolean

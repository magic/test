import type { Window, Document } from 'happy-dom'

export {
  type SimpleEvent,
  type ImageInstance,
  type ImageConstructor,
  type CanvasRenderingContext2D,
  type CustomWindow,
} from './types.js'

export { parsePngDimensions, createImagePolyfill } from './image.js'

export { createCanvasPolyfill } from './canvas.js'

export { createFakeWebGL2Context, initWebGL, initImageBitmap, initFakeXR } from './webgl.js'

export { initFakeAudio, type FakeAudioOptions } from './audio.js'

export {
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
} from './webgpu.js'

export { initWorkerShim } from './worker.js'

export { initMaplibre, type InitMaplibreOptions } from './maplibre.js'

import {
  initGlobals,
  hasTrackedTimerGlobals,
  armDomLazy,
  freezeRaf,
  unfreezeRaf,
} from './globals.js'

export { initGlobals, hasTrackedTimerGlobals, armDomLazy, freezeRaf, unfreezeRaf }

export const initDOM = (): { window: Window; document: Document } => {
  return initGlobals()
}

export const getDocument = (): Document => {
  const { document } = initGlobals()
  return document
}

export const getWindow = (): Window => {
  const { window } = initGlobals()
  return window
}

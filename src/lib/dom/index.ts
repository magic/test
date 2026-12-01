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

export { createFakeWebGL2Context, installFakeWebGL2 } from './webgl.js'

export { installWorkerShim } from './worker.js'

export { initMaplibre, type InitMaplibreOptions } from './maplibre.js'

import { initGlobals, hasTrackedTimerGlobals } from './globals.js'

export { initGlobals, hasTrackedTimerGlobals }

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

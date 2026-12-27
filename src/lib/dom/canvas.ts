// Type-only import: erased at compile time, no runtime native-module load.
import type { Canvas } from '@napi-rs/canvas/node-canvas.js'
import type { Window } from 'happy-dom'

import { createRequire } from 'node:module'

import is from '@magic/types'

import { isObj } from '../guards.js'

type CanvasModule = typeof import('@napi-rs/canvas/node-canvas.js')

let canvasModule: CanvasModule | null = null
let canvasLoadError: Error | null = null

// Load the canvas native module lazily on first use instead of at module
// load. This repo's polyfill used to import the native binding
// unconditionally, so a broken environment (missing system library,
// prebuild/ABI mismatch) took down the whole run at collection time and in
// every worker. Now:
// - projects whose tests never touch canvas never load the native module,
// - a load failure surfaces as a catchable error in the one test that needs
//   canvas, with an actionable message (see .plans/FIX_HANG.md, B5).
const getCanvasModule = (): CanvasModule => {
  if (canvasModule) {
    return canvasModule
  }
  if (canvasLoadError) {
    throw canvasLoadError
  }
  try {
    const require = createRequire(import.meta.url)
    const mod = require('@napi-rs/canvas/node-canvas.js') as CanvasModule
    canvasModule = mod
    return mod
  } catch (e) {
    canvasLoadError = is.instance(e, Error) ? e : new Error(String(e))
    throw canvasLoadError
  }
}

let origGetContext: ((type: string, ...args: unknown[]) => unknown) | null = null

/** The slice of the window the polyfill touches (happy-dom's types don't
 *  expose these element methods, hence the structural view). */
interface CanvasProtoWorld {
  HTMLCanvasElement: {
    prototype: {
      getContext: (type: string, ...args: unknown[]) => unknown
      toDataURL: (mimeType?: string, quality?: number) => string
      toBlob: (callback: (blob: unknown) => void, mimeType?: string, quality?: number) => void
      width: number
      height: number
    }
  }
  Blob?: new (parts: unknown[], options?: { type?: string }) => unknown
}

export const createCanvasPolyfill = (win?: Window): void => {
  // The window is optional for backward compatibility with direct callers
  // (e.g. the canvas tests call createCanvasPolyfill() bare). When omitted,
  // the global window is used — reading it triggers the lazy DOM build if
  // it has not happened yet, exactly like the original implementation,
  // which read globalThis.HTMLCanvasElement directly.
  const w = (win ?? (globalThis.window as unknown as Window)) as unknown as CanvasProtoWorld
  const HTMLCanvasElement = w.HTMLCanvasElement

  if (origGetContext) {
    return
  }

  // Captured in a local so the patched method below can delegate without a
  // non-null assertion (the module-level slot is only a re-install guard).
  const origGetContextFn = HTMLCanvasElement.prototype.getContext
  origGetContext = origGetContextFn

  // The native canvas backing an element — created on first real use, which
  // is also where the native module loads (getCanvasModule).
  const ensureNodeCanvas = (el: {
    width: number
    height: number
    _nodeCanvas?: Canvas
  }): Canvas => {
    if (!el._nodeCanvas) {
      const { createCanvas } = getCanvasModule()
      el._nodeCanvas = createCanvas(el.width || 300, el.height || 150)
    }
    return el._nodeCanvas
  }

  HTMLCanvasElement.prototype.getContext = function (
    this: { width: number; height: number; _nodeCanvas?: Canvas },
    type: string,
    ...args: unknown[]
  ): unknown {
    if (type !== '2d') {
      return origGetContextFn.call(this, type, ...args)
    }

    // First real canvas use: load the native module here. A broken native
    // module throws a catchable Error that fails this test (and the suite),
    // instead of aborting the whole process at startup.
    const { Image: NativeImage, loadImage, Canvas: NativeCanvas } = getCanvasModule()

    const nodeCanvas = ensureNodeCanvas(this)

    const ctx = nodeCanvas.getContext('2d')

    // The runtime napi-rs 2d context speaks the node-canvas API (variable
    // drawImage args, toDataURL on the context) which does not match the DOM
    // lib types for SKRSContext2D, so the polyfill installs its shims through
    // this locally-typed view. The original methods are kept for delegation.
    const shim = ctx as unknown as {
      drawImage: (image: unknown, ...args: unknown[]) => void
      toDataURL?: (mimeType?: string, quality?: number) => string
    }
    const originalDrawImage = shim.drawImage.bind(shim)
    // napi-rs keeps encoding on the canvas object, not the 2d context
    const originalToDataURL = nodeCanvas.toDataURL.bind(nodeCanvas) as (
      mimeType?: string,
      quality?: number,
    ) => string

    const drawImageFn = (img: unknown, ...drawArgs: unknown[]): void => {
      if (!isObj(img)) {
        originalDrawImage(img, ...drawArgs)
        return
      }

      if (is.instance(img, NativeImage) || img._nodeCanvasImage) {
        const nodeImg = is.instance(img, NativeImage) ? img : img._nodeCanvasImage
        originalDrawImage(nodeImg, ...drawArgs)
        return
      }

      if (is.instance(img, NativeCanvas)) {
        originalDrawImage(img, ...drawArgs)
        return
      }

      const imgSrc = img.src
      if (is.string(imgSrc) && imgSrc.startsWith('data:image')) {
        loadImage(imgSrc)
          .then(loadedImg => {
            originalDrawImage(loadedImg, ...drawArgs)
          })
          .catch(() => {})
        return
      }

      originalDrawImage(img, ...drawArgs)
    }

    const toDataURLFn = (mimeType = 'image/png', quality?: number): string =>
      originalToDataURL(mimeType, quality) || ''

    shim.drawImage = drawImageFn
    shim.toDataURL = toDataURLFn

    return ctx
  }

  /*
   * happy-dom's canvas cannot rasterize: its toBlob hands back an empty
   * Blob (and toDataURL is equally useless). Delegate both element-level
   * methods to the node-canvas backing the getContext patch — downstream
   * tests needed exactly this instead of a test-side `_nodeCanvas`
   * workaround (see .plans/ARQR_improvements.md). The same lazy native
   * module load applies: toBlob/toDataURL on a canvas that never had a
   * context still rasterizes (an empty canvas is a valid raster).
   */
  HTMLCanvasElement.prototype.toDataURL = function (
    this: { width: number; height: number; _nodeCanvas?: Canvas },
    mimeType?: string,
    quality?: number,
  ): string {
    // napi-rs types toDataURL/toBuffer with literal-mime overloads; the DOM
    // API passes any mime string plus a numeric quality. Same runtime
    // acceptance the existing context-level shims rely on — go through a
    // locally-typed view (defaults: undefined mime → image/png).
    const encode = ensureNodeCanvas(this) as unknown as {
      toDataURL: (mimeType?: string, quality?: number) => string
    }
    return encode.toDataURL(mimeType, quality)
  }

  HTMLCanvasElement.prototype.toBlob = function (
    this: { width: number; height: number; _nodeCanvas?: Canvas },
    callback: (blob: unknown) => void,
    mimeType: string = 'image/png',
    quality?: number,
  ): void {
    const encode = ensureNodeCanvas(this) as unknown as {
      toBuffer: (mimeType?: string, quality?: number) => Buffer
    }
    const buffer = encode.toBuffer(mimeType, quality)
    // The window's Blob is the one the DOM globals install (globalThis.Blob
    // === win.Blob), so `blob instanceof Blob` holds in tests either way.
    const BlobCtor: new (parts: unknown[], options?: { type?: string }) => unknown =
      w.Blob ?? (globalThis.Blob as new (parts: unknown[], options?: { type?: string }) => unknown)
    callback(new BlobCtor([buffer], { type: mimeType }))
  }
}

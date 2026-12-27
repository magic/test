import type { Window } from 'happy-dom'
import type { ImageInstance, ImageConstructor } from './types.js'

import { createRequire } from 'node:module'

import is from '@magic/types'

import { isArr, isObj } from '../guards.js'

// The @napi-rs/canvas native binding is loaded lazily on first data-URL use
// (same pattern as ./canvas.ts): it is a ~85ms native-module load that every
// process paying for it (main, every worker, every loader thread) does not
// need unless a test actually decodes a PNG data URL through the Image
// polyfill.
let nativeLoadImage: ((dataUrl: string) => Promise<unknown>) | null = null
const getNativeLoadImage = (): ((dataUrl: string) => Promise<unknown>) => {
  if (!nativeLoadImage) {
    const require = createRequire(import.meta.url)
    nativeLoadImage = (
      require('@napi-rs/canvas/node-canvas.js') as {
        loadImage: (dataUrl: string) => Promise<unknown>
      }
    ).loadImage
  }
  return nativeLoadImage
}

export const parsePngDimensions = (dataUrl: string): { width: number; height: number } => {
  try {
    const base64 = dataUrl.split(',')[1]
    if (!base64) {
      return { width: 1, height: 1 }
    }

    const binary = atob(base64.slice(0, 100))
    if (binary.length < 24) {
      return { width: 1, height: 1 }
    }

    const width =
      (binary.charCodeAt(16) << 24) |
      (binary.charCodeAt(17) << 16) |
      (binary.charCodeAt(18) << 8) |
      binary.charCodeAt(19)
    const height =
      (binary.charCodeAt(20) << 24) |
      (binary.charCodeAt(21) << 16) |
      (binary.charCodeAt(22) << 8) |
      binary.charCodeAt(23)

    return { width: width || 1, height: height || 1 }
  } catch {
    return { width: 1, height: 1 }
  }
}

/* ---------------------------------------------------------------------------
 * Image polyfill
 *
 * `new Image()` + a data-URL `src` must behave like a browser: decode via
 * @napi-rs/canvas, expose width/height/complete, and notify BOTH handler
 * styles — the `onload`/`onerror` property handlers AND listeners registered
 * with `addEventListener` (component code overwhelmingly uses the latter).
 *
 * Design rules (see .plans/COMPONENTS.md, P2):
 *  - The overrides live on a per-window INTERMEDIATE prototype, never on the
 *    shared HTMLImageElement.prototype. The old implementation mutated the
 *    shared prototype (addEventListener/dispatchEvent no-ops, replaced src
 *    setter), which silently killed event handling for every <img> in the
 *    DOM — document.createElement('img') included.
 *  - `window.Image === globalThis.Image`: installDomGlobals installs the
 *    polyfill on the window as well, so `new window.Image()` and `new Image()`
 *    are the same class with the same event behavior.
 *  - Decode failures fire `error`, not `load` (the old code fired `load` on
 *    the catch path).
 * ------------------------------------------------------------------------ */

/* ---------------------------------------------------------------------------
 * Pending-decode registry (OPEN_ISSUES §8 P4 instrumentation)
 *
 * A test that times out with a FileReader/Image promise chain still pending
 * needs to know WHICH link stalled: the @napi-rs/canvas native decode, or
 * the DOM timer system happy-dom's FileReader relies on (see timerProbe.ts).
 * Every in-flight native decode registers here and unregisters on settle.
 * The registry lives on a Symbol.for slot so multiple copies of this module
 * in one process report into ONE list (same cross-copy pattern as the
 * listener registry below).
 * ------------------------------------------------------------------------ */

const PENDING_DECODES_KEY = Symbol.for('@magic/test.image-pending-decodes')

type PendingDecode = { start: number; label: string }

const isPendingDecode = (v: unknown): v is PendingDecode =>
  isObj(v) && is.number(v.start) && is.str(v.label)

/** @internal testable accessor — the live pending-decode list (shared slot) */
export const getPendingImageDecodes = (): PendingDecode[] => {
  const g = globalThis as Record<PropertyKey, unknown>
  const stored = g[PENDING_DECODES_KEY]
  if (isArr(stored) && stored.every(isPendingDecode)) {
    return stored
  }
  const list: PendingDecode[] = []
  g[PENDING_DECODES_KEY] = list
  return list
}

/**
 * One-line description of in-flight native image decodes, for timeout
 * diagnostics. Empty string when nothing is pending.
 */
export const describePendingImageDecodes = (): string => {
  const list = getPendingImageDecodes()
  if (list.length === 0) {
    return ''
  }
  let oldest = list[0]!.start
  for (const d of list) {
    if (d.start < oldest) {
      oldest = d.start
    }
  }
  return `image decodes pending: ${list.length} (oldest ${Math.round(Date.now() - oldest)}ms)`
}

type ImageListener = ((event: never) => void) | { handleEvent: (event: never) => void }
type ListenerEntry = { listener: ImageListener; once: boolean }
type ListenerMap = Map<string, ListenerEntry[]>

// Symbol.for keys: two copies of this module can coexist in one process (see
// the SHARED_WINDOW_KEY comment in globals.ts), so the per-instance listener
// registry and the cross-copy identity marker must live in shared slots.
const LISTENERS_KEY = Symbol.for('@magic/test.image-listeners')
const POLYFILL_KEY = Symbol.for('@magic/test.image-polyfill')
// Set on an instance while the NATIVE src setter runs: happy-dom dispatches
// its own synchronous 'load' for data URLs from inside there; the polyfill
// fires its notification from the decode promise instead (after
// width/height/complete and _nodeCanvasImage are in place), so the native
// dispatch must not double-fire.
const SUPPRESS_NATIVE_KEY = Symbol.for('@magic/test.image-suppress-native')

const getListenerMap = (img: object): ListenerMap | undefined => {
  const map = (img as Record<PropertyKey, unknown>)[LISTENERS_KEY]
  // instanceof narrows to Map<any, any>, which IS a ListenerMap — no cast.
  return map instanceof Map ? map : undefined
}

const imagePolyfillCache = new WeakMap<Window, new () => ImageInstance>()
export const createImagePolyfill = (win: Window): new () => ImageInstance => {
  const cached = imagePolyfillCache.get(win)
  if (cached) {
    // installDomGlobals() re-runs on every initGlobals() call; the polyfill
    // must keep a STABLE identity per window or `instanceof Image` checks on
    // an Image created before a reinstall would see a different prototype.
    return cached
  }
  const OriginalImage = win.Image as unknown as ImageConstructor

  // Cross-module-copy identity: if another copy of this module already built
  // the polyfill for this window (win.Image was replaced with it), reuse that
  // class instead of wrapping the wrapper.
  const existing = (OriginalImage as unknown as Record<PropertyKey, unknown>)[POLYFILL_KEY]
  if (existing) {
    const reuse = existing as new () => ImageInstance
    imagePolyfillCache.set(win, reuse)
    return reuse
  }

  const HTMLImageElement = win.HTMLImageElement as unknown as { prototype: ImageInstance }
  const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')

  /*
   * Intermediate prototype between PolyfilledImage and the native Image:
   * `img instanceof win.Image` and `img instanceof win.HTMLImageElement` both
   * hold, while elements created via document.createElement('img') keep the
   * untouched native prototype (real event handling, real src setter).
   *
   * It must hang off OriginalImage.prototype, NOT off HTMLImageElement.
   * prototype: happy-dom's WindowContextClassExtender replaces window.Image
   * with a per-window SUBCLASS whose prototype carries PropertySymbol.window
   * (the element's window binding — HTMLElement.onSetAttribute reads it on
   * every attribute change). Skipping that prototype breaks every setAttribute
   * on the polyfilled instance.
   */
  const polyProto = Object.create(OriginalImage.prototype) as ImageInstance &
    Record<string, unknown>

  const PolyfilledImage = function (this: ImageInstance): ImageInstance {
    const img = new (OriginalImage as new () => ImageInstance)()
    Object.setPrototypeOf(img, polyProto)
    return img
  } as unknown as new () => ImageInstance

  PolyfilledImage.prototype = polyProto
  polyProto.constructor = PolyfilledImage

  Object.defineProperty(polyProto, '_nodeCanvasImage', {
    value: null,
    writable: true,
    configurable: true,
    enumerable: false,
  })
  Object.defineProperty(polyProto, 'onload', {
    value: null,
    writable: true,
    configurable: true,
    enumerable: false,
  })
  Object.defineProperty(polyProto, 'onerror', {
    value: null,
    writable: true,
    configurable: true,
    enumerable: false,
  })

  polyProto.addEventListener = function (
    this: ImageInstance,
    type: string,
    listener: ImageListener,
    options?: boolean | { once?: boolean } | null,
  ): void {
    let map = getListenerMap(this)
    if (!map) {
      map = new Map()
      Object.defineProperty(this, LISTENERS_KEY, {
        value: map,
        enumerable: false,
        configurable: true,
        writable: true,
      })
    }
    const once = isObj(options) ? Boolean(options.once) : false
    const list = map.get(type) ?? []
    list.push({ listener, once })
    map.set(type, list)
  }

  polyProto.removeEventListener = function (
    this: ImageInstance,
    type: string,
    listener: ImageListener,
  ): void {
    const map = getListenerMap(this)
    if (!map) {
      return
    }
    const list = map.get(type)
    if (!list) {
      return
    }
    const idx = list.findIndex(entry => entry.listener === listener)
    if (idx !== -1) {
      list.splice(idx, 1)
    }
    if (list.length === 0) {
      map.delete(type)
    }
  }

  const invokeListener = (entry: ListenerEntry, img: ImageInstance, event: unknown): void => {
    const listener = entry.listener
    // Listeners are STORED with `never` event params (the contravariance
    // trick that makes any listener shape assignable); erasing the param at
    // the single invocation point is the boundary for that trick.
    if (is.fn(listener)) {
      ;(listener as (event: unknown) => void).call(img, event)
      return
    }
    if (is.object(listener)) {
      const handleEvent = listener.handleEvent
      if (is.fn(handleEvent)) {
        ;(handleEvent as (event: unknown) => void).call(listener, event)
      }
    }
  }

  const fireListeners = (img: ImageInstance, type: string, event: unknown): void => {
    const map = getListenerMap(img)
    if (!map) {
      return
    }
    const list = map.get(type)
    if (!list || list.length === 0) {
      return
    }
    for (const entry of [...list]) {
      if (entry.once) {
        const current = map.get(type)
        const idx = current ? current.indexOf(entry) : -1
        if (idx !== -1 && current) {
          current.splice(idx, 1)
        }
      }
      invokeListener(entry, img, event)
    }
  }

  // Explicit dispatchEvent (user code): browser semantics — invoke the
  // tracked listeners for the event type. A pass-through while the native
  // src setter is running (SUPPRESS_NATIVE_KEY), see above.
  polyProto.dispatchEvent = function (this: ImageInstance, event: { type?: string }): boolean {
    const self = this as ImageInstance & Record<PropertyKey, unknown>
    if (self[SUPPRESS_NATIVE_KEY]) {
      return true
    }
    const type = event?.type
    if (is.string(type)) {
      fireListeners(this, type, event)
    }
    return true
  }

  // Fire one notification (load or error): the `on<type>` property handler
  // first, then the tracked addEventListener registrations — the same event
  // object for both, like a real dispatch.
  const notify = (img: ImageInstance, type: 'load' | 'error'): void => {
    const event = new win.Event(type)
    const handler = (img as ImageInstance & Record<string, unknown>)[`on${type}`]
    if (is.fn(handler)) {
      handler.call(img, event)
    }
    fireListeners(img, type, event)
  }

  Object.defineProperty(polyProto, 'src', {
    get(): string {
      if (srcDesc?.get) {
        return srcDesc.get.call(this)
      }
      return ''
    },
    set(value: string): void {
      if (value && value.startsWith('data:image')) {
        const { width, height } = parsePngDimensions(value)

        if (srcDesc?.set) {
          // happy-dom dispatches its own synchronous 'load' (data URLs) /
          // 'error' (invalid URLs) from inside the native setter — suppress
          // it; the decode promise below fires the real notification.
          const img = this as ImageInstance & Record<PropertyKey, unknown>
          img[SUPPRESS_NATIVE_KEY] = true
          try {
            srcDesc.set.call(this, value)
          } finally {
            img[SUPPRESS_NATIVE_KEY] = false
          }
        }

        Object.defineProperty(this, 'width', {
          value: width,
          writable: true,
          configurable: true,
          enumerable: true,
        })
        Object.defineProperty(this, 'height', {
          value: height,
          writable: true,
          configurable: true,
          enumerable: true,
        })
        Object.defineProperty(this, 'complete', {
          value: true,
          writable: true,
          configurable: true,
          enumerable: true,
        })

        const img = this as ImageInstance & { _nodeCanvasImage?: unknown }
        // P4 instrumentation: track the in-flight native decode so a timed-out
        // test can report whether the decode (or the DOM timer system) stalled.
        const pending = getPendingImageDecodes()
        const entry: PendingDecode = { start: Date.now(), label: value.slice(0, 64) }
        pending.push(entry)
        const settle = (): void => {
          const idx = pending.indexOf(entry)
          if (idx !== -1) {
            pending.splice(idx, 1)
          }
        }
        getNativeLoadImage()(value)
          .then((nodeImg: unknown) => {
            settle()
            img._nodeCanvasImage = nodeImg
            notify(img, 'load')
          })
          .catch(() => {
            settle()
            // Decode failure is an ERROR, not a load (browsers fire `error`).
            notify(img, 'error')
          })
      } else {
        if (srcDesc?.set) {
          srcDesc.set.call(this, value)
        }
      }
    },
    configurable: true,
  })

  // Marker for other module copies (see POLYFILL_KEY above): holds the class
  // itself, so a copy that finds it can reuse it instead of wrapping it.
  Object.defineProperty(PolyfilledImage, POLYFILL_KEY, {
    value: PolyfilledImage,
    enumerable: false,
    configurable: true,
  })

  imagePolyfillCache.set(win, PolyfilledImage)
  return PolyfilledImage
}

import type { Test } from '#src/types.js'

import is from '@magic/types'

import { initGlobals } from '#lib/dom/globals.js'
import { parsePngDimensions, createImagePolyfill } from '#lib/dom/image.js'

const getWin = () => (globalThis as { window?: { Event: new (t: string) => unknown } }).window

export default [
  // parsePngDimensions
  {
    fn: () => parsePngDimensions('data:image/png;base64,'),
    expect: { width: 1, height: 1 },
    info: 'empty base64 returns 1x1',
  },
  {
    fn: () => parsePngDimensions('not-a-data-url'),
    expect: { width: 1, height: 1 },
    info: 'non-data URL returns 1x1',
  },
  {
    fn: () => parsePngDimensions(''),
    expect: { width: 1, height: 1 },
    info: 'empty string returns 1x1',
  },
  {
    fn: () => parsePngDimensions('data:image/png;base64,AA=='),
    expect: { width: 1, height: 1 },
    info: 'too short base64 returns 1x1',
  },
  {
    fn: () =>
      parsePngDimensions(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      ),
    expect: { width: 1, height: 1 },
    info: 'valid 1x1 PNG returns 1x1',
  },
  {
    fn: () => {
      const result = parsePngDimensions(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAICAIAAADZnw1bAAAAHElEQVQ4y2P8z8DwAFFEJTBmAMrwHAxGgxGKBhQAABNhAAe7qKfIAAAAASUVORK5CYII=',
      )
      return result.width > 0 && result.height > 0
    },
    expect: true,
    info: 'valid PNG returns positive dimensions',
  },
  {
    fn: () => parsePngDimensions('data:image/jpeg;base64,/9j/4AAQ'),
    expect: { width: 1, height: 1 },
    info: 'non-PNG mime type returns 1x1',
  },
  {
    fn: () => parsePngDimensions('data:image/png;base64,AAAA'),
    expect: { width: 1, height: 1 },
    info: 'valid header but zero dimensions returns 1x1',
  },
  {
    fn: () => {
      const result = parsePngDimensions(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAPklEQVQ4T2NkYGD4z8BAAowMDAz/YzUzMjKiVAFqLxgYGP4zMDAw4BowMjKiVAGjDgIwYQAAGkYB/yY7xEAAAAAASUVORK5CYII=',
      )
      return result.width > 0 && result.height > 0
    },
    expect: true,
    info: 'another valid PNG returns positive dimensions',
  },
  {
    fn: () => parsePngDimensions('data:image/png;base64,!!!!'),
    expect: { width: 1, height: 1 },
    info: 'invalid base64 falls back to 1x1 via catch',
  },
  // createImagePolyfill
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as {
        src: string
        width: number
        height: number
        complete: boolean
        dispatchEvent: (e: unknown) => boolean
      }
      img.src = 'http://example.com/pic.png'
      return {
        src: img.src,
        width: img.width,
        dispatch: img.dispatchEvent(new win.Event('load')),
        isProto: Object.getPrototypeOf(img) === PolyImage.prototype,
      }
    },
    expect: (v: { src: string; width: number; dispatch: boolean; isProto: boolean }) =>
      v.src === 'http://example.com/pic.png' && v.width === 0 && v.dispatch === true && v.isProto,
    info: 'polyfilled image stores non-data URLs via the original src setter',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as {
        src: string
        width: number
        height: number
        complete: boolean
        onload: ((e: unknown) => void) | null
        _nodeCanvasImage?: unknown
      }
      let loaded = 0
      img.onload = () => loaded++
      // A REAL 1x1 PNG — the old fixture here was a truncated base64 blob
      // whose header claimed 40x8; napi rejects it and the old polyfill
      // masked the failure by firing `load` on the catch path (P2.2).
      img.src =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      for (let i = 0; i < 50 && loaded === 0; i++) {
        await new Promise(r => setTimeout(r, 20))
      }
      return {
        width: img.width,
        height: img.height,
        complete: img.complete,
        loaded,
        hasNode: !!img._nodeCanvasImage,
        srcReadsBack: img.src.startsWith('data:image/png'),
      }
    },
    expect: (v: {
      width: number
      height: number
      complete: boolean
      loaded: number
      hasNode: boolean
      srcReadsBack: boolean
    }) =>
      v.width === 1 &&
      v.height === 1 &&
      v.complete === true &&
      v.loaded === 1 &&
      v.hasNode === true &&
      v.srcReadsBack,
    info: 'polyfilled image sets parsed dimensions + complete and fires onload for a valid PNG data URL',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as {
        src: string
        width: number
        height: number
        onload: ((e: unknown) => void) | null
        _nodeCanvasImage?: unknown
      }
      let loaded = 0
      img.onload = () => loaded++
      img.src = 'data:image/svg+xml,notapng'
      for (let i = 0; i < 50 && loaded === 0; i++) {
        await new Promise(r => setTimeout(r, 20))
      }
      return { width: img.width, height: img.height, loaded, hasNode: !!img._nodeCanvasImage }
    },
    // Decode failure fires `error`, NOT `load` (.plans/COMPONENTS.md, P2).
    // The wait loop is long enough that a (wrong) load notification would land.
    expect: (v: { width: number; height: number; loaded: number; hasNode: boolean }) =>
      v.width === 1 && v.height === 1 && v.loaded === 0 && v.hasNode === false,
    info: 'polyfilled image falls back to 1x1 and does NOT fire onload when the data URL is not loadable',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as {
        addEventListener: (t: string, l: unknown) => void
        src: string
      }
      const events: string[] = []
      img.addEventListener('load', (e: { type: string }) => events.push(e.type))
      img.addEventListener('error', (e: { type: string }) => events.push(e.type))
      img.src = 'data:image/png;base64,!!!!'
      for (let i = 0; i < 50 && events.length === 0; i++) {
        await new Promise(r => setTimeout(r, 20))
      }
      return events
    },
    expect: (v: unknown) =>
      is.array(v) && (v as string[]).length === 1 && (v as string[])[0] === 'error',
    info: 'decode failure fires error listeners (not load) — addEventListener registrations are invoked',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as unknown as {
        addEventListener: (t: string, l: unknown, o?: unknown) => void
        removeEventListener: (t: string, l: unknown) => void
        src: string
        width: number
      }
      let loadCalls = 0
      let onceCalls = 0
      const listener = () => {
        loadCalls++
      }
      const onceListener = () => {
        onceCalls++
      }
      const png =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      img.addEventListener('load', listener)
      img.addEventListener('load', onceListener, { once: true })
      img.src = png
      for (let i = 0; i < 50 && loadCalls === 0; i++) {
        await new Promise(r => setTimeout(r, 20))
      }
      const firstRun = { loadCalls, onceCalls, width: img.width }
      // removeEventListener stops the plain listener; a second src set must
      // fire nothing (the once-listener is spent after the first load).
      img.removeEventListener('load', listener)
      img.src = png
      await new Promise(r => setTimeout(r, 100))
      return { ...firstRun, afterRemove: { loadCalls, onceCalls } }
    },
    expect: (v: {
      loadCalls: number
      onceCalls: number
      width: number
      afterRemove: { loadCalls: number; onceCalls: number }
    }) =>
      v.loadCalls === 1 &&
      v.onceCalls === 1 &&
      v.width === 1 &&
      v.afterRemove.loadCalls === 1 &&
      v.afterRemove.onceCalls === 1,
    info: 'addEventListener load listeners fire once (once option + removeEventListener honored)',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      const img = new PolyImage() as {
        addEventListener: (t: string, l: unknown) => void
        dispatchEvent: (e: unknown) => boolean
      }
      const types: string[] = []
      img.addEventListener('load', (e: { type: string }) => types.push(e.type))
      const ok = img.dispatchEvent(new win.Event('load'))
      return { ok, types }
    },
    expect: (v: { ok: boolean; types: string[] }) => v.ok === true && v.types.join() === 'load',
    info: 'explicit dispatchEvent invokes tracked listeners and returns true',
  },
  {
    fn: async () => {
      initGlobals()
      const win = getWin()!
      const PolyImage = createImagePolyfill(win as never)
      // Regression guard: the polyfill overrides must live on an intermediate
      // prototype — document.createElement('img') keeps the NATIVE prototype
      // (real addEventListener, real src setter).
      const el = (
        win as unknown as { document: { createElement: (t: string) => unknown } }
      ).document.createElement('img') as unknown as {
        addEventListener: unknown
      }
      const proto = Object.getPrototypeOf(el) as { addEventListener: unknown }
      const polyProto = PolyImage.prototype as unknown as { addEventListener: unknown }
      return {
        nativeAddEventListener: proto.addEventListener !== polyProto.addEventListener,
        notPolyfilled: !(el instanceof PolyImage),
      }
    },
    expect: (v: { nativeAddEventListener: boolean; notPolyfilled: boolean }) =>
      v.nativeAddEventListener === true && v.notPolyfilled === true,
    info: 'createElement(img) is untouched by the polyfill (no shared-prototype mutation)',
  },
  {
    fn: async () => {
      initGlobals()
      return {
        same:
          (globalThis as { Image?: unknown }).Image ===
          (getWin() as { Image?: unknown } | undefined)?.Image,
        isPolyfilled: is.fn((globalThis as { Image?: unknown }).Image),
      }
    },
    expect: (v: { same: boolean; isPolyfilled: boolean }) => v.same === true && v.isPolyfilled,
    info: 'window.Image === globalThis.Image (identity unified)',
  },
] satisfies Test[]

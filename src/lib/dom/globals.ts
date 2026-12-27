// Type-only at compile time; the RUNTIME load is lazy (see loadHappyDom)
// because this module is imported for its pure timer-scoping utilities
// (beginTimerScope) by processes that may never touch the DOM. happy-dom
// takes ~150ms to import per isolate; every worker thread pays it once,
// so keeping it out of the module graph of non-DOM paths is worth a lot.
import type { Document as HappyDocument, Window as HappyWindow } from 'happy-dom'

import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'

import is from '@magic/types'

import { isObj } from '../guards.js'

import { createCanvasPolyfill } from './canvas.js'
import { createImagePolyfill } from './image.js'

let window: HappyWindow | null = null
let document: HappyDocument | null = null

let happyDom: typeof import('happy-dom') | null = null
const loadHappyDom = (): typeof import('happy-dom') => {
  if (!happyDom) {
    // CJS require of the same module the ESM graph would load (happy-dom
    // ships a single CJS build, no exports map) — one instance per process,
    // shared by all worker threads.
    const require = createRequire(import.meta.url)
    happyDom = require('happy-dom') as typeof import('happy-dom')
  }
  return happyDom
}

// A process must have exactly ONE happy-dom window. Multiple copies of this
// module can be loaded in the same process (e.g. the dist/ build and the src/
// build of this package imported side by side — the native test runner mounts
// `component:` tests through the dist mount while test files import the src
// mount). Each copy used to create its own Window; the last `initGlobals()`
// call wins the global class references (Comment, Node, Text, ...), so a later
// mount swapping `globalThis.document`/`window` back to the other window left
// `instanceof Comment` checks in the Svelte runtime comparing against the
// wrong window's classes, mis-anchoring `{#if}` blocks.
// The Symbol.for key lets a copy that has not created a window yet adopt the
// window an earlier copy already installed.
export const SHARED_WINDOW_KEY = Symbol.for('@magic/test.happy-dom.window')

const sharedWindow = (): HappyWindow | null =>
  ((globalThis as Record<PropertyKey, unknown>)[SHARED_WINDOW_KEY] as HappyWindow | undefined) ??
  null

const setSharedWindow = (win: HappyWindow): void => {
  ;(globalThis as Record<PropertyKey, unknown>)[SHARED_WINDOW_KEY] = win
}

export const define = (
  target: Record<string | symbol, unknown>,
  key: string | symbol,
  value: unknown,
): void => {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  })
}

/* ---------------------------------------------------------------------------
 * DOM timer lifecycle tracking
 *
 * Node timers scheduled through the window (happy-dom forwards them to real
 * node timers) are ref'd. Two problems if they outlive the code that
 * scheduled them:
 *   1. correctness — a leftover callback firing into a LATER test;
 *   2. process lifetime — pending timers stall the runner's natural exit.
 *
 * So the installed setTimeout/setInterval wrappers record every ID in:
 *   - a process-wide registry (for the CLI's end-of-run backstop sweep), and
 *   - the active timer scope's bucket, when one is active. The runner opens
 *     a scope per suite (beforeAll → afterAll) and a nested one per test,
 *     and `end()` clears the bucket — so a test's timers die when the test
 *     is done, not at process exit.
 *
 * AsyncLocalStorage scopes (instead of set-diffing) make parallel
 * main-thread suites safe: each test's async context carries its own bucket,
 * so one test's sweep can never clear a sibling test's pending timers.
 *
 * The state lives on globalThis under a Symbol.for key — NOT in module
 * scope — because two copies of this module can coexist in one process (the
 * dist build the loader installs the wrappers with and the src build test
 * files import); both must see the same registry and the same ALS. Each
 * worker thread has its own globalThis, so the state stays per-process.
 * -------------------------------------------------------------------------- */

type TimerBucket = {
  timeouts: Set<unknown>
  intervals: Set<unknown>
}

type TimerState = {
  /** every pending ID scheduled through the DOM globals (backstop sweep) */
  registry: Set<unknown>
  /** per-execution-context buckets (suite → test nesting) */
  als: AsyncLocalStorage<TimerBucket | undefined>
}

// Marker for the installed timer wrappers (checked cross-module-copy:
// src/lib/svelte/mount.ts must not clobber them with the raw window
// methods — see hasTrackedTimerGlobals).
const TRACKED_TIMER_KEY = Symbol.for('@magic/test.tracked-timer')

const markTracked = (fn: unknown): void => {
  try {
    Object.defineProperty(fn, TRACKED_TIMER_KEY, {
      value: true,
      enumerable: false,
      configurable: true,
      writable: false,
    })
  } catch {
    // exotic function — the marker is a hint, not a contract
  }
}

/**
 * True when the process's setTimeout global is the tracked wrapper installed
 * by initGlobals (as opposed to the raw window methods or node natives).
 * Used by the svelte mount path, which must not overwrite them — doing so
 * would silently disable timer tracking for the rest of the run (every
 * main-thread component mount hit this).
 */
export const hasTrackedTimerGlobals = (): boolean => {
  const st = globalThis.setTimeout as unknown as Record<PropertyKey, unknown> | undefined
  return !!st && st[TRACKED_TIMER_KEY] === true
}

export const TIMER_STATE_KEY = Symbol.for('@magic/test.dom-timers')

const isTimerState = (v: unknown): v is TimerState =>
  isObj(v) && v.registry instanceof Set && v.als instanceof AsyncLocalStorage

const getTimerState = (): TimerState => {
  const g = globalThis as Record<PropertyKey, unknown>
  const stored = g[TIMER_STATE_KEY]
  if (isTimerState(stored)) {
    return stored
  }
  const st: TimerState = {
    registry: new Set<unknown>(),
    als: new AsyncLocalStorage<TimerBucket | undefined>(),
  }
  g[TIMER_STATE_KEY] = st
  return st
}

const DOM_TIMER_TRACKING_CAP = 10_000

const recordDomTimer = (id: unknown, kind: 'timeout' | 'interval'): void => {
  const st = getTimerState()
  st.registry.add(id)
  // Long-lived workers must not grow the registry without bound; above the
  // cap we drop tracking (scopes keep working — the registry only feeds the
  // end-of-run backstop).
  if (st.registry.size > DOM_TIMER_TRACKING_CAP) {
    st.registry.clear()
  }
  const bucket = st.als.getStore()
  if (bucket) {
    if (kind === 'timeout') {
      bucket.timeouts.add(id)
    } else {
      bucket.intervals.add(id)
    }
  }
}

const untrackDomTimer = (id: unknown): void => {
  getTimerState().registry.delete(id)
}

export type TimerScope = {
  /**
   * Run fn with this scope as the active timer context. Timers scheduled
   * inside (including in promises and nested timer callbacks) are recorded
   * in this scope's bucket, not any outer scope's.
   */
  run: <T>(fn: () => T) => T
  /**
   * Clear every timer recorded in this bucket (via the installed
   * clearTimeout/clearInterval, so already-fired and already-cleared IDs are
   * no-ops) and return how many were cleared. Safe to call once at the
   * boundary the scope covers (test end / suite end).
   */
  end: () => number
}

export const beginTimerScope = (): TimerScope => {
  const st = getTimerState()
  const bucket: TimerBucket = { timeouts: new Set<unknown>(), intervals: new Set<unknown>() }
  const end = (): number => {
    let cleared = 0
    for (const id of bucket.timeouts) {
      try {
        clearTimeout(id as string | number | NodeJS.Timeout)
        cleared++
      } catch {
        // never let a weird ID break teardown
      }
    }
    for (const id of bucket.intervals) {
      try {
        clearInterval(id as string | number | NodeJS.Timeout)
        cleared++
      } catch {
        // never let a weird ID break teardown
      }
    }
    bucket.timeouts.clear()
    bucket.intervals.clear()
    return cleared
  }
  return {
    run: <T>(fn: () => T): T => st.als.run(bucket, fn),
    end,
  }
}

/**
 * End-of-run backstop: unref (not clear) every ID still pending in the
 * process-wide registry, so the process can exit naturally. Called by the
 * CLI after the run — by then per-test/per-suite scopes have already cleared
 * what they owned; anything left here escaped scoping (module-top-level
 * schedules, timers created through replaced globals) and is no longer live
 * test work. Returns how many IDs were processed.
 */
export const releaseDomHandles = (): number => {
  const st = getTimerState()
  let released = 0
  for (const id of st.registry) {
    try {
      const t = id as { unref?: () => unknown } | null | undefined
      if (is.function(t?.unref)) {
        t.unref()
      }
      released++
    } catch {
      // never let a weird timer ID break teardown
    }
  }
  st.registry.clear()
  return released
}

/** @internal test helper — how many DOM timers are currently tracked */
export const trackedDomTimerCount = (): number => getTimerState().registry.size

/**
 * Timeout diagnostic (OPEN_ISSUES §8 P4): is the DOM's timer system alive?
 *
 * happy-dom's FileReader drives `#readFile` through `window.setTimeout`
 * (bound to the tracked global timers); under CPU contention those timers can
 * starve and the read never resolves — the P4 suspect for load-related 30s
 * timeouts. Called ONLY from the timeout failure path (runTestCore): schedule
 * a 0ms timer on the shared window and race it against a real-time budget.
 * 'starved' => the window's timer system did not fire within the budget.
 */
export const probeDomTimerHealth = async (budgetMs = 150): Promise<'ok' | 'starved' | 'no-dom'> => {
  const win = sharedWindow()
  if (!win) {
    return 'no-dom'
  }
  return await new Promise<'ok' | 'starved'>(resolve => {
    let done = false
    const real = setTimeout(() => {
      if (!done) {
        done = true
        resolve('starved')
      }
    }, budgetMs)
    try {
      win.setTimeout(() => {
        if (done) {
          return
        }
        done = true
        clearTimeout(real)
        resolve('ok')
      }, 0)
    } catch {
      if (!done) {
        done = true
        clearTimeout(real)
        resolve('starved')
      }
    }
  })
}

/* ---------------------------------------------------------------------------
 * Lazy DOM
 *
 * The heavy part of DOM setup (require('happy-dom') — 611 CJS files — plus
 * `new Window()`) used to run EAGERLY in every process that imports this
 * package: the main process at collection, EVERY isolated test worker
 * (measured 0.1–10.5s each under run load), and every ESM loader thread.
 * Most isolated test files never touch the DOM at all.
 *
 * `armDomLazy()` used to install, cheaply (no happy-dom):
 *   - the tracked timer wrappers (delegating to Node's native timers until a
 *     window exists), and
 *   - getters for every DOM global that trigger the one-time happy-dom build
 *     on first read (or record the write for after the build, so a
 *     pre-build `globalThis.localStorage = mock` still wins).
 *
 * The EAGER build is now the DEFAULT again (see .plans/COMPONENTS.md, P3):
 * NODE_OWNED_DOM_KEYS (File, Blob, FormData, URL, ...) cannot carry lazy
 * getters — arming them trips Node's lazy-builtin machinery / V8 internal
 * checks — so they keep NODE's classes until the build runs. A test that
 * constructs `new File(...)` before touching any lazy-armed key then gets a
 * File that happy-dom's FileReader rejects (brand race:
 * "parameter 1 is not of type 'Blob'"), deterministically in single-file
 * runs and intermittently under mixed access. Running the build before the
 * first test module is imported removes the race; the cost already existed
 * (it just landed inside a test's import phase instead of at runner start).
 *
 * MAGIC_TEST_LAZY_DOM=1 opts back into the lazy getters (the old default).
 * MAGIC_TEST_EAGER_DOM=1 is still accepted as a no-op (it asks for the
 * default).
 * -------------------------------------------------------------------------- */

/**
 * Native timer capture for the lazy-DOM fallback. The first copy of this
 * module to be evaluated records the real Node timers in a Symbol.for slot:
 * at module-evaluation time no copy has installed a wrapper yet (a wrapper
 * requires some copy of this module to be evaluated first), so the captured
 * values are the genuine natives. Later copies (evaluated after another
 * copy installed wrappers) reuse the slot and never mistake a wrapper for
 * the native.
 */
const NATIVE_TIMERS_KEY = Symbol.for('@magic/test.native-timers')
type NativeTimers = {
  setTimeout: (...args: unknown[]) => unknown
  clearTimeout: (...args: unknown[]) => void
  setInterval: (...args: unknown[]) => unknown
  clearInterval: (...args: unknown[]) => void
}
const g0 = globalThis as Record<PropertyKey, unknown>
let nativeTimers = g0[NATIVE_TIMERS_KEY] as NativeTimers | undefined
if (!nativeTimers) {
  nativeTimers = {
    setTimeout: globalThis.setTimeout as unknown as (...args: unknown[]) => unknown,
    clearTimeout: globalThis.clearTimeout as unknown as (...args: unknown[]) => void,
    setInterval: globalThis.setInterval as unknown as (...args: unknown[]) => unknown,
    clearInterval: globalThis.clearInterval as unknown as (...args: unknown[]) => void,
  }
  g0[NATIVE_TIMERS_KEY] = nativeTimers
}

/**
 * Every DOM global installDomGlobals() installs, for arming the lazy
 * getters. The HTML/SVG-prefix list is generated from the pinned happy-dom
 * version:
 *   node -e "const{Window}=require('happy-dom');const w=new Window({url:'http://localhost/'});
 *     console.log(JSON.stringify(Object.entries(w).filter(([k,v])=>(k.startsWith('HTML')||k.startsWith('SVG'))&&typeof v==='function').map(([k])=>k).sort()))"
 * If a happy-dom upgrade adds constructors missing from this list they are
 * simply "undefined until the first DOM build" in this process (self-heals
 * when the build installs them) — no correctness impact, the build path
 * still derives its own list from the live window.
 *
 * NOTE: 'globalThis' itself is NOT armed: a getter for that key re-enters
 * itself on the bare-identifier read inside the getter (and inside
 * define()'s own descriptor lookup), which trips a V8 internal check
 * (LookupIterator::ACCESSOR). The build installs it as a plain data
 * property, as before.
 */
const LAZY_DOM_STATIC_KEYS: readonly string[] = [
  'document',
  'window',
  'self',
  'navigator',
  'location',
  'history',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Document',
  'DocumentFragment',
  'Comment',
  'Text',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'InputEvent',
  'TouchEvent',
  'PointerEvent',
  'ErrorEvent',
  'WheelEvent',
  'FocusEvent',
  'ProgressEvent',
  'AnimationEvent',
  'TransitionEvent',
  'PopStateEvent',
  'HashChangeEvent',
  'UIEvent',
  'FormData',
  'File',
  'FileList',
  'Blob',
  'URL',
  'URLSearchParams',
  'MutationObserver',
  'IntersectionObserver',
  'ResizeObserver',
  'PerformanceObserver',
  'FileReader',
  'Image',
  'HTMLImageElement',
  'HTMLCanvasElement',
  'devicePixelRatio',
  'matchMedia',
  'ImageData',
  'getComputedStyle',
  'TextEncoder',
  'TextDecoder',
  'atob',
  'btoa',
  'Storage',
  'sessionStorage',
  'localStorage',
  'Headers',
  'Request',
  'Response',
  'AbortController',
  'AbortSignal',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'XMLHttpRequest',
  'DOMParser',
  'XMLSerializer',
  'WebSocket',
  'CustomElementRegistry',
  'customElements',
  'MessagePort',
  'MediaStream',
  'MediaStreamTrack',
  'Audio',
  'addEventListener',
  'removeEventListener',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'queueMicrotask',
]
const LAZY_DOM_HTML_SVG_KEYS: readonly string[] = [
  'HTMLAnchorElement',
  'HTMLAreaElement',
  'HTMLAudioElement',
  'HTMLBRElement',
  'HTMLBaseElement',
  'HTMLBodyElement',
  'HTMLButtonElement',
  'HTMLCanvasElement',
  'HTMLCollection',
  'HTMLDListElement',
  'HTMLDataElement',
  'HTMLDataListElement',
  'HTMLDetailsElement',
  'HTMLDialogElement',
  'HTMLDivElement',
  'HTMLDocument',
  'HTMLElement',
  'HTMLEmbedElement',
  'HTMLFieldSetElement',
  'HTMLFormControlCollection',
  'HTMLFormElement',
  'HTMLHRElement',
  'HTMLHeadElement',
  'HTMLHeadingElement',
  'HTMLHtmlElement',
  'HTMLIFrameElement',
  'HTMLImageElement',
  'HTMLInputElement',
  'HTMLLIElement',
  'HTMLLabelElement',
  'HTMLLegendElement',
  'HTMLLinkElement',
  'HTMLMapElement',
  'HTMLMediaElement',
  'HTMLMenuElement',
  'HTMLMetaElement',
  'HTMLMeterElement',
  'HTMLModElement',
  'HTMLOListElement',
  'HTMLObjectElement',
  'HTMLOptGroupElement',
  'HTMLOptionElement',
  'HTMLOptionsCollection',
  'HTMLOutputElement',
  'HTMLParagraphElement',
  'HTMLParamElement',
  'HTMLPictureElement',
  'HTMLPreElement',
  'HTMLProgressElement',
  'HTMLQuoteElement',
  'HTMLScriptElement',
  'HTMLSelectElement',
  'HTMLSlotElement',
  'HTMLSourceElement',
  'HTMLSpanElement',
  'HTMLStyleElement',
  'HTMLTableCaptionElement',
  'HTMLTableCellElement',
  'HTMLTableColElement',
  'HTMLTableElement',
  'HTMLTableRowElement',
  'HTMLTableSectionElement',
  'HTMLTemplateElement',
  'HTMLTextAreaElement',
  'HTMLTimeElement',
  'HTMLTitleElement',
  'HTMLTrackElement',
  'HTMLUListElement',
  'HTMLUnknownElement',
  'HTMLVideoElement',
  'SVGAngle',
  'SVGAnimateElement',
  'SVGAnimateMotionElement',
  'SVGAnimateTransformElement',
  'SVGAnimatedAngle',
  'SVGAnimatedBoolean',
  'SVGAnimatedEnumeration',
  'SVGAnimatedInteger',
  'SVGAnimatedLength',
  'SVGAnimatedLengthList',
  'SVGAnimatedNumber',
  'SVGAnimatedNumberList',
  'SVGAnimatedPreserveAspectRatio',
  'SVGAnimatedRect',
  'SVGAnimatedString',
  'SVGAnimatedTransformList',
  'SVGAnimationElement',
  'SVGCircleElement',
  'SVGClipPathElement',
  'SVGComponentTransferFunctionElement',
  'SVGDefsElement',
  'SVGDescElement',
  'SVGElement',
  'SVGEllipseElement',
  'SVGEvent',
  'SVGFEBlendElement',
  'SVGFEColorMatrixElement',
  'SVGFEComponentTransferElement',
  'SVGFECompositeElement',
  'SVGFEConvolveMatrixElement',
  'SVGFEDiffuseLightingElement',
  'SVGFEDisplacementMapElement',
  'SVGFEDistantLightElement',
  'SVGFEDropShadowElement',
  'SVGFEFloodElement',
  'SVGFEFuncAElement',
  'SVGFEFuncBElement',
  'SVGFEFuncGElement',
  'SVGFEFuncRElement',
  'SVGFEGaussianBlurElement',
  'SVGFEImageElement',
  'SVGFEMergeElement',
  'SVGFEMergeNodeElement',
  'SVGFEMorphologyElement',
  'SVGFEOffsetElement',
  'SVGFEPointLightElement',
  'SVGFESpecularLightingElement',
  'SVGFESpotLightElement',
  'SVGFETileElement',
  'SVGFETurbulenceElement',
  'SVGFilterElement',
  'SVGForeignObjectElement',
  'SVGGElement',
  'SVGGeometryElement',
  'SVGGradientElement',
  'SVGGraphicsElement',
  'SVGImageElement',
  'SVGLength',
  'SVGLengthList',
  'SVGLineElement',
  'SVGLinearGradientElement',
  'SVGMPathElement',
  'SVGMarkerElement',
  'SVGMaskElement',
  'SVGMatrix',
  'SVGMetadataElement',
  'SVGNumber',
  'SVGNumberList',
  'SVGPathElement',
  'SVGPatternElement',
  'SVGPoint',
  'SVGPointList',
  'SVGPolygonElement',
  'SVGPolylineElement',
  'SVGPreserveAspectRatio',
  'SVGRadialGradientElement',
  'SVGRect',
  'SVGRectElement',
  'SVGSVGElement',
  'SVGScriptElement',
  'SVGSetElement',
  'SVGStopElement',
  'SVGStringList',
  'SVGStyleElement',
  'SVGSwitchElement',
  'SVGSymbolElement',
  'SVGTSpanElement',
  'SVGTextElement',
  'SVGTextPathElement',
  'SVGTextPositioningElement',
  'SVGTitleElement',
  'SVGTransform',
  'SVGTransformList',
  'SVGUnitTypes',
  'SVGUseElement',
  'SVGViewElement',
  'SVGZoomEvent',
]
const LAZY_DOM_KEYS: readonly string[] = [
  ...new Set<string>([...LAZY_DOM_STATIC_KEYS, ...LAZY_DOM_HTML_SVG_KEYS]),
]

/**
 * DOM globals that a FRESH Node 24 process already owns on globalThis.
 * These must NOT be armed with lazy getters: for the "lazy builtin" subset
 * (FormData, URL, Blob, File, WebSocket, ...) even a mere
 * getOwnPropertyDescriptor() or re-definition triggers Node's internal
 * lazy-builtin machinery (it compiles undici synchronously), which would
 * defeat the point of lazy arming — and re-defining such a key while one
 * of our own getters is mid-flight trips a V8 internal check (crash).
 * They keep Node's values until the build installs the window's values
 * (the build's redefinition triggers the same materialization the old
 * eager flow always triggered — same cost, just deferred to build time).
 * NOTE: keep in sync with `node -e "for (const k of [...]) ..." ` probes
 * if the supported Node range changes.
 */
const NODE_OWNED_DOM_KEYS: ReadonlySet<string> = new Set([
  'navigator',
  'Event',
  'CustomEvent',
  'FormData',
  'File',
  'Blob',
  'URL',
  'URLSearchParams',
  'PerformanceObserver',
  'TextEncoder',
  'TextDecoder',
  'atob',
  'btoa',
  'Headers',
  'Request',
  'Response',
  'AbortController',
  'AbortSignal',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'WebSocket',
  'MessagePort',
  'fetch',
  'queueMicrotask',
])

// Re-entrancy guard: initGlobals() can be called from inside its own
// install (a lazy getter firing from within the Window constructor or a
// polyfill). A re-entrant call reports the current state instead of
// recursing; the getters then serve values straight from the window object.
let domBusy = false
let lazyArmed = false

/**
 * Node-native globals stashed right before the happy-dom build replaces them.
 *
 * NODE_OWNED_DOM_KEYS are globals a fresh Node process provides itself
 * (fetch, WebSocket, …). The build overwrites them with happy-dom's
 * emulations — correct for DOM tests, wrong for framework internals that need
 * the REAL thing (the CDP browser driver's WebSocket, for one). Each is
 * captured once, here, so `getPristineGlobal` serves the native value
 * regardless of import order.
 */
const pristineGlobals = new Map<string, unknown>()

/**
 * The Node-native global for `key`, captured before the DOM build replaced
 * it — or `undefined` when the build never replaced it (then the current
 * global IS the native one; callers can fall back to it).
 */
export const getPristineGlobal = <T = unknown>(key: string): T | undefined =>
  pristineGlobals.get(key) as T | undefined

// Writes to DOM globals that arrived before the build (e.g. a test
// installing a mock at module top level). Applied after installDomGlobals
// installs the window values so the user's write wins — the same semantics
// as assigning to the already-installed writable globals.
const pendingDomOverrides = new Map<string, unknown>()

/**
 * The tracked timer wrappers. Delegate to the happy-dom window when it
 * exists, to Node's native timers when it does not (lazy-DOM state).
 * happy-dom forwards timers to real Node timers — its returned ID is the
 * Node Timeout object itself — so a clear in the "wrong" mode is a no-op,
 * and clearing BOTH sides always works regardless of which mode scheduled
 * the timer (e.g. a withTimeout() 30s timer set pre-build must still be
 * clearable post-build).
 */
const installTimerWrappers = (): void => {
  if (hasTrackedTimerGlobals()) {
    return // a sibling module copy already installed the wrappers
  }
  const trackedSetTimeout = (
    cb: (...args: never[]) => void,
    ms?: number | null,
    ...args: unknown[]
  ) => {
    const id = window
      ? window.setTimeout(cb, ms ?? undefined, ...args)
      : nativeTimers!.setTimeout(cb, ms, ...args)
    recordDomTimer(id, 'timeout')
    return id
  }
  const trackedClearTimeout = (id?: unknown) => {
    untrackDomTimer(id)
    if (id === undefined) {
      return
    }
    try {
      if (window) {
        // happy-dom forwards to Node's timers, so real IDs ARE NodeJS.Timeout
        // objects; the try/catch below (not this claim) is the safety net.
        window.clearTimeout(id as NodeJS.Timeout)
      }
    } catch {
      // ID unknown to the window — the native clear below handles it
    }
    try {
      nativeTimers!.clearTimeout(id)
    } catch {
      // foreign ID — no-op
    }
  }
  const trackedSetInterval = (
    cb: (...args: never[]) => void,
    ms?: number | null,
    ...args: unknown[]
  ) => {
    const id = window
      ? window.setInterval(cb, ms ?? undefined, ...args)
      : nativeTimers!.setInterval(cb, ms, ...args)
    recordDomTimer(id, 'interval')
    return id
  }
  const trackedClearInterval = (id?: unknown) => {
    untrackDomTimer(id)
    if (id === undefined) {
      return
    }
    try {
      if (window) {
        window.clearInterval(id as NodeJS.Timeout)
      }
    } catch {
      // ID unknown to the window — the native clear below handles it
    }
    try {
      nativeTimers!.clearInterval(id)
    } catch {
      // foreign ID — no-op
    }
  }
  for (const fn of [
    trackedSetTimeout,
    trackedClearTimeout,
    trackedSetInterval,
    trackedClearInterval,
  ]) {
    markTracked(fn)
  }
  define(globalThis, 'setTimeout', trackedSetTimeout)
  define(globalThis, 'clearTimeout', trackedClearTimeout)
  define(globalThis, 'setInterval', trackedSetInterval)
  define(globalThis, 'clearInterval', trackedClearInterval)
}
// Marker for the one-shot Animation.cancel shim (installDomGlobals runs on
// every initGlobals() call; the shim must be applied once per window).
const ANIMATION_CANCEL_PATCHED = Symbol.for('@magic/test.animation-cancel-patched')

/**
 * Install every DOM global from a built window. Idempotent — runs once on
 * the fresh build and again on every subsequent initGlobals() call (the old
 * fast path re-installed only a subset; a full re-install keeps the
 * post-lazy-arming state identical to the post-eager-build state). The
 * one-shot patches (canvas polyfill, Document.body accessor,
 * Animation.cancel shim, Image polyfill identity) are each individually
 * guarded.
 */
/**
 * The pre-lazy fast path, preserved exactly: re-assert the event-related
 * globals on EVERY initGlobals() call (so happy-dom's Event wins even when
 * Node's native Event has overwritten it — see the original comment).
 * Deliberately does NOT reinstall the other DOM globals: a re-install would
 * clobber post-build user mutations (e.g. a test that mocked localStorage
 * after the lazy build).
 */
const reinstallEventGlobals = (win: HappyWindow): void => {
  define(globalThis, 'addEventListener', win.addEventListener.bind(win))
  define(globalThis, 'removeEventListener', win.removeEventListener.bind(win))
  // Re-set Event globals to ensure happy-dom's Event is used
  // (Node.js native Event may have overwritten it)
  define(globalThis, 'Event', win.Event)
  define(globalThis, 'CustomEvent', win.CustomEvent)
  define(globalThis, 'MouseEvent', win.MouseEvent)
  define(globalThis, 'KeyboardEvent', win.KeyboardEvent)
  define(globalThis, 'InputEvent', win.InputEvent)
  define(globalThis, 'TouchEvent', win.TouchEvent)
  define(globalThis, 'PointerEvent', win.PointerEvent)
  define(globalThis, 'ErrorEvent', win.ErrorEvent)
  define(globalThis, 'WheelEvent', win.WheelEvent)
  define(globalThis, 'FocusEvent', win.FocusEvent)
  define(globalThis, 'ProgressEvent', win.ProgressEvent)
  define(globalThis, 'AnimationEvent', win.AnimationEvent)
  define(globalThis, 'TransitionEvent', win.TransitionEvent)
  define(globalThis, 'PopStateEvent', win.PopStateEvent)
  define(globalThis, 'HashChangeEvent', win.HashChangeEvent)
  define(globalThis, 'UIEvent', win.UIEvent)
}

const installDomGlobals = (win: HappyWindow): void => {
  // Unconditional force replace — exactly the original define() semantics:
  // the build replaces every DOM global with the window's value, including
  // Node-owned globals (the navigator accessor, the lazy-builtin data
  // properties). The original eager flow ran this in every process, so the
  // lazy flow must do the same (it also triggers the same lazy-builtin
  // materialization — same cost, deferred to build time).
  const installValue = (key: string, value: unknown): void => {
    // Stash the Node-native value before replacing it (see pristineGlobals).
    if (NODE_OWNED_DOM_KEYS.has(key) && !pristineGlobals.has(key)) {
      const current = (globalThis as Record<string, unknown>)[key]
      if (current !== undefined) {
        pristineGlobals.set(key, current)
      }
    }
    Object.defineProperty(globalThis, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    })
  }
  installValue('document', (win as unknown as { document: HappyDocument }).document)
  installValue('window', win)
  installValue('self', win)
  installValue('navigator', win.navigator)
  installValue('location', win.location)
  installValue('history', win.history)
  // Re-set addEventListener/removeEventListener + Event globals on every
  // call to ensure happy-dom's Event is used (Node.js native Event may have
  // overwritten it).
  installValue('addEventListener', win.addEventListener.bind(win))
  installValue('removeEventListener', win.removeEventListener.bind(win))
  installValue('Node', win.Node)
  installValue('Element', win.Element)
  installValue('HTMLElement', win.HTMLElement)
  installValue('SVGElement', win.SVGElement)
  installValue('Document', win.Document)
  installValue('DocumentFragment', win.DocumentFragment)
  installValue('Comment', win.Comment)
  installValue('Text', win.Text)
  installValue('Event', win.Event)
  installValue('CustomEvent', win.CustomEvent)
  installValue('MouseEvent', win.MouseEvent)
  installValue('KeyboardEvent', win.KeyboardEvent)
  installValue('InputEvent', win.InputEvent)
  installValue('TouchEvent', win.TouchEvent)
  installValue('PointerEvent', win.PointerEvent)
  installValue('ErrorEvent', win.ErrorEvent)
  installValue('WheelEvent', win.WheelEvent)
  installValue('FocusEvent', win.FocusEvent)
  installValue('ProgressEvent', win.ProgressEvent)
  installValue('AnimationEvent', win.AnimationEvent)
  installValue('TransitionEvent', win.TransitionEvent)
  installValue('PopStateEvent', win.PopStateEvent)
  installValue('HashChangeEvent', win.HashChangeEvent)
  installValue('UIEvent', win.UIEvent)

  installValue('FormData', win.FormData)
  installValue('File', win.File)
  installValue('FileList', win.FileList)
  installValue('Blob', win.Blob)
  installValue('URL', win.URL)
  installValue('URLSearchParams', win.URLSearchParams)

  installValue('MutationObserver', win.MutationObserver)
  installValue('IntersectionObserver', win.IntersectionObserver)
  installValue('ResizeObserver', win.ResizeObserver)
  installValue('PerformanceObserver', win.PerformanceObserver)

  installValue('FileReader', win.FileReader)

  const PolyfilledImage = createImagePolyfill(win)
  installValue('Image', PolyfilledImage)
  // Unify identity: `window.Image === globalThis.Image` (see
  // .plans/COMPONENTS.md, P2). Components that use `new window.Image()` and
  // components using a bare `Image` must get the SAME class — with the split
  // the window kept happy-dom's native class (addEventListener on its
  // instances behaved differently from the polyfilled ones).
  try {
    ;(win as unknown as { Image: unknown }).Image = PolyfilledImage
  } catch {
    // exotic window — the globalThis install above still holds
  }
  installValue('HTMLImageElement', win.HTMLImageElement)

  installValue('HTMLCanvasElement', win.HTMLCanvasElement)
  createCanvasPolyfill(win)

  // Browser globals that libraries reference as bare identifiers (maplibre-gl
  // reads devicePixelRatio without a `window.` prefix). Missing from here they
  // are ReferenceErrors that abort Svelte mounts.
  installValue('devicePixelRatio', win.devicePixelRatio)

  // maplibre-gl's prefersReducedMotion getter probes the BARE `matchMedia`
  // global. Svelte effects that call map.easeTo()/flyTo() hit it mid-flush —
  // without the alias the ReferenceError aborts the whole state update, so a
  // `{#if map}` update never reaches the DOM.
  installValue('matchMedia', win.matchMedia.bind(win))

  // maplibre constructs ImageData bare when decoding tile pixel data.
  installValue('ImageData', win.ImageData)

  // maplibre probes `Document.prototype.body` via getOwnPropertyDescriptor
  // (not a plain property read); happy-dom only defines `body` further up the
  // prototype chain. Install an own accessor delegating to the inherited
  // getter.
  if (!Object.getOwnPropertyDescriptor(win.Document.prototype, 'body')) {
    const parent = Object.getPrototypeOf(win.Document.prototype)
    const real = parent && Object.getOwnPropertyDescriptor(parent, 'body')
    Object.defineProperty(win.Document.prototype, 'body', {
      configurable: true,
      get(this: unknown) {
        return real?.get ? (real.get as () => HTMLElement | null).call(this) : null
      },
    })
  }

  // happy-dom's Animation.cancel() throws an AbortError when called on a
  // finished animation (e.g. from an onfinish handler). Browsers never throw
  // from cancel(), and Svelte's transitions call cancel() inside onfinish to
  // drop the dummy delay animation — an uncaught throw there escapes happy-
  // dom's event dispatch and crashes the whole test process. Swallow it.
  const animationProto = (win.Animation?.prototype ?? null) as {
    cancel?: () => void
  } | null
  // One-shot guard: installDomGlobals re-runs on every initGlobals() call;
  // without this the shim re-wraps an already-wrapped cancel, growing a
  // chain of identical wrappers.
  const existingCancel = animationProto?.cancel
  const cancelFlag = existingCancel as unknown as Record<PropertyKey, unknown> | undefined
  if (existingCancel && cancelFlag && !cancelFlag[ANIMATION_CANCEL_PATCHED]) {
    cancelFlag[ANIMATION_CANCEL_PATCHED] = true
    const origCancel = existingCancel
    animationProto!.cancel = function (this: { finished?: Promise<unknown> }) {
      try {
        // happy-dom rejects animation.finished on cancel(). Browsers do too,
        // but the browser flows that matter (Svelte transitions) don't await
        // it, so the rejection is unhandled — and the runner's
        // unhandledRejection handler exits the whole process. Attach a no-op
        // catch so the rejection can never escape.
        const finished = this?.finished as Promise<unknown> | undefined
        if (is.function(finished?.catch)) {
          finished.catch(() => {})
        }
        origCancel.call(this)
      } catch {
        // match browser behavior: cancel() never throws
      }
    }
  }

  // Svelte transition functions (fade/blur/...) call the BARE global
  // getComputedStyle when an out-transition starts at unmount. window has it,
  // but without this alias the call is a ReferenceError that kills the test.
  define(
    globalThis,
    'getComputedStyle',
    (win.getComputedStyle as unknown as (el: unknown, pseudo?: string | null) => unknown).bind(win),
  )

  installValue('TextEncoder', win.TextEncoder)
  installValue('TextDecoder', win.TextDecoder)
  installValue('atob', win.atob)
  installValue('btoa', win.btoa)

  installValue('Storage', win.Storage)
  installValue('sessionStorage', win.sessionStorage)
  installValue('localStorage', win.localStorage)

  installValue('Headers', win.Headers)
  installValue('Request', win.Request)
  installValue('Response', win.Response)
  installValue('AbortController', win.AbortController)
  installValue('AbortSignal', win.AbortSignal)

  installValue('ReadableStream', win.ReadableStream)
  installValue('WritableStream', win.WritableStream)
  installValue('TransformStream', win.TransformStream)

  installValue('XMLHttpRequest', win.XMLHttpRequest)
  installValue('DOMParser', win.DOMParser)
  installValue('XMLSerializer', win.XMLSerializer)

  installValue('WebSocket', win.WebSocket)

  installValue('CustomElementRegistry', win.CustomElementRegistry)
  installValue('customElements', win.customElements)

  installValue('MessagePort', win.MessagePort)

  installValue('MediaStream', win.MediaStream)
  installValue('MediaStreamTrack', win.MediaStreamTrack)

  installValue('Audio', win.Audio)

  const winRecord = win
  for (const [key, value] of Object.entries(winRecord)) {
    if (key.startsWith('HTML') && is.fn(value)) {
      installValue(key, value)
    }
  }

  for (const [key, value] of Object.entries(winRecord)) {
    if (key.startsWith('SVG') && is.fn(value)) {
      installValue(key, value)
    }
  }

  installValue('globalThis', globalThis)

  installValue('requestAnimationFrame', win.requestAnimationFrame)
  installValue('cancelAnimationFrame', win.cancelAnimationFrame)

  installValue('fetch', win.fetch)
  installValue('queueMicrotask', win.queueMicrotask)

  // A write to a DOM global that arrived before the build (through the
  // armed setter) wins over the window value — mirrors assigning to the
  // already-installed writable globals.
  if (pendingDomOverrides.size > 0) {
    for (const [key, value] of pendingDomOverrides) {
      installValue(key, value)
    }
    pendingDomOverrides.clear()
  }

  installTimerWrappers()
}

/**
 * Set up the DOM globals for this process (see file header): EAGER build by
 * default (the happy-dom window exists before any test module is imported —
 * no File/Blob brand race), tracked timer wrappers + lazy getters when
 * MAGIC_TEST_LAZY_DOM=1 opts into the deferred build. Idempotent. Called by
 * the import paths (index.ts, importFileInWorker.ts, readRecursive.ts,
 * tsLoader.ts, node-test-runner.ts).
 *
 * MAGIC_TEST_LAZY_DOM=1 → arm lazy getters, build on first DOM access.
 * MAGIC_TEST_EAGER_DOM=1 → no-op (eager is the default now).
 */
export const armDomLazy = (): void => {
  if (lazyArmed) {
    return
  }
  lazyArmed = true
  const wantLazy =
    process.env.MAGIC_TEST_LAZY_DOM === '1' && process.env.MAGIC_TEST_EAGER_DOM !== '1'
  if (!wantLazy) {
    initGlobals()
    return
  }
  installTimerWrappers()
  for (const key of LAZY_DOM_KEYS) {
    if (NODE_OWNED_DOM_KEYS.has(key)) {
      continue // Node owns it: arming would trigger its lazy-builtin load
    }
    try {
      const getter = (): unknown => {
        const r = initGlobals()
        if (domBusy) {
          // Mid-build re-entrancy: the global may not be installed yet.
          // Serve it straight from the window object (undefined when the
          // Window constructor itself triggered this, pre-assignment).
          if (key === 'document') {
            return r.document
          }
          const w = r.window as unknown as Record<string, unknown> | null | undefined
          return w ? w[key] : undefined
        }
        // Post-build: the install replaced this accessor with a data
        // property for every key it installs. Read through the descriptor
        // so keys the install does NOT define (e.g. a key that Node lacks
        // and the install omits) never re-enter this getter.
        const desc = Object.getOwnPropertyDescriptor(globalThis, key)
        if (desc && !desc.get) {
          return desc.value
        }
        // No data value installed for this key: fall back to the window's
        // own member (happy-dom defines the corresponding API on Window).
        const w = r.window as unknown as Record<string, unknown> | null | undefined
        return w ? w[key] : undefined
      }
      Object.defineProperty(globalThis, key, {
        configurable: true,
        enumerable: true,
        get: getter,
        set(value: unknown) {
          if (window) {
            // Post-build write: force-replace our own accessor (the build
            // did not install this key, so it is still armed) with a data
            // property. Keys the build did install are data properties
            // already; redefining them is equivalent to plain assignment.
            Object.defineProperty(globalThis, key, {
              configurable: true,
              enumerable: true,
              writable: true,
              value,
            })
            return
          }
          pendingDomOverrides.set(key, value)
        },
      })
    } catch {
      // Not configurable in this environment: stays as-is (Node native)
      // until the build redefines it.
    }
  }
}

export const initGlobals = (): { window: HappyWindow; document: HappyDocument } => {
  if (domBusy) {
    // Re-entrant call (a lazy getter fired from inside the build): report
    // the current state instead of recursing. Callers treat undefined as
    // "not ready yet".
    return {
      window: window as HappyWindow,
      document: document as HappyDocument,
    }
  }
  domBusy = true
  try {
    if (!window && !document) {
      const existing = sharedWindow()
      if (existing && existing.document) {
        window = existing
        document = existing.document as unknown as HappyDocument
      }
    }
    if (!window || !document) {
      // happy-dom's BrowserWindow binds globalThis.setTimeout/clearTimeout/
      // setInterval/clearInterval into its internal TIMER object at MODULE
      // EVALUATION time. The tracked wrappers are installed by arming
      // (before any window exists), so if they were in place during the
      // module load, window.setTimeout would recurse forever:
      // trackedSetTimeout -> window.setTimeout -> TIMER.setTimeout
      // (= trackedSetTimeout) -> window.setTimeout -> ...
      // Restore the captured natives for the module load + Window
      // construction, then put the wrappers back. (The eager flow never
      // hit this: there, the wrappers were installed after the window
      // existed.) This also keeps happy-dom's environment probes (e.g.
      // IS_NODE_JS_TIMEOUT_ENVIRONMENT, read from setTimeout.toString())
      // seeing the same natives the eager flow saw.
      const hadWrappers = hasTrackedTimerGlobals()
      if (hadWrappers) {
        g0.setTimeout = nativeTimers.setTimeout
        g0.clearTimeout = nativeTimers.clearTimeout
        g0.setInterval = nativeTimers.setInterval
        g0.clearInterval = nativeTimers.clearInterval
      }
      try {
        window = new (loadHappyDom().Window)({ url: 'http://localhost/' })
      } finally {
        if (hadWrappers) {
          installTimerWrappers()
        }
      }
      setSharedWindow(window)
      document = window!.document as unknown as HappyDocument
      installDomGlobals(window!)
    } else {
      setSharedWindow(window!)
      reinstallEventGlobals(window!)
    }
  } finally {
    domBusy = false
  }
  return {
    window: window!,
    document: document!,
  }
}

/* ---------------------------------------------------------------------------
 * rAF freeze
 *
 * happy-dom implements requestAnimationFrame with setImmediate, so any
 * rAF-driven loop (render loops, three.js WebGLAnimation, app-level frame
 * loops) keeps firing between and after tests on the main thread — crashing
 * on half-torn-down state and burning CPU for the rest of the suite.
 * freezeRaf() replaces rAF with a no-op so those loops die silently;
 * unfreezeRaf() puts the real functions back (the pair matters: parallel
 * suites in the same process may await a frame, which would deadlock
 * against a permanent freeze).
 *
 * Both globalThis and the window are patched: three.js WebGLAnimation
 * captures `self` (the happy-dom Window) as its rAF context, so patching
 * only globalThis leaves window-bound loops alive.
 *
 * State lives under a Symbol.for key (same convention as the timer
 * registry): two copies of this module can coexist in one process and must
 * agree on whether rAF is frozen and what the originals were.
 * ----------------------------------------------------------------------- */

const RAF_FREEZE_KEY = Symbol.for('@magic/test.raf-freeze')

type RafFreezeState = {
  raf: unknown
  cancel: unknown
  winRaf: unknown
  winCancel: unknown
}

const rafFrozen = (): RafFreezeState | undefined =>
  ((globalThis as Record<PropertyKey, unknown>)[RAF_FREEZE_KEY] as RafFreezeState | undefined) ??
  undefined

const rafNoop = (): number => 0
const cancelNoop = (): undefined => undefined

/**
 * Replace requestAnimationFrame/cancelAnimationFrame on globalThis and the
 * happy-dom window with no-ops (rAF resolves to 0, callbacks never fire).
 *
 * Already-queued frames still fire once — setImmediate is not cancelable
 * through the patch. Idempotent: a second call does not clobber the captured
 * originals. Freeze is process-wide within a worker; call unfreezeRaf() when
 * the suite that needed it is done, or rely on worker isolation.
 */
export const freezeRaf = (): void => {
  if (rafFrozen()) {
    return
  }
  const { window: win } = initGlobals()
  const g = globalThis as Record<PropertyKey, unknown>
  const w = win as unknown as Record<PropertyKey, unknown>
  const state: RafFreezeState = {
    raf: g.requestAnimationFrame,
    cancel: g.cancelAnimationFrame,
    winRaf: w.requestAnimationFrame,
    winCancel: w.cancelAnimationFrame,
  }
  ;(globalThis as Record<PropertyKey, unknown>)[RAF_FREEZE_KEY] = state
  define(g, 'requestAnimationFrame', rafNoop)
  define(g, 'cancelAnimationFrame', cancelNoop)
  define(w, 'requestAnimationFrame', rafNoop)
  define(w, 'cancelAnimationFrame', cancelNoop)
}

/**
 * Restore the requestAnimationFrame/cancelAnimationFrame originals captured
 * by freezeRaf. No-op when rAF is not frozen or when freezeRaf captured
 * nothing (never happens in practice — the guard keeps the pair symmetric).
 */
export const unfreezeRaf = (): void => {
  const state = rafFrozen()
  if (!state) {
    return
  }
  delete (globalThis as Record<PropertyKey, unknown>)[RAF_FREEZE_KEY]
  const g = globalThis as Record<PropertyKey, unknown>
  define(g, 'requestAnimationFrame', state.raf)
  define(g, 'cancelAnimationFrame', state.cancel)
  const { window: win } = initGlobals()
  const w = win as unknown as Record<PropertyKey, unknown>
  define(w, 'requestAnimationFrame', state.winRaf)
  define(w, 'cancelAnimationFrame', state.winCancel)
}

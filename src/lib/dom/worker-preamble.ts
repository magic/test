import { parentPort } from 'node:worker_threads'

import is from '@magic/types'

// Worker-side setup that emulates just enough of the Web Worker global
// scope for a browser worker bundle (e.g. maplibre-gl's worker script) to
// run inside a node worker_thread. This file is the first import of the
// generated worker entry that installWorkerShim() writes — the bundle's
// top-level code sees these globals before it runs.

if (!parentPort) {
  throw new Error('worker-preamble: not running in a worker thread')
}

interface WorkerGlobal {
  onmessage: ((ev: { data: unknown }) => void) | null
  onerror: ((ev: { error: unknown }) => void) | null
  addEventListener: (type: string, cb: (ev: unknown) => void) => void
  removeEventListener: (type: string, cb: (ev: unknown) => void) => void
  dispatchEvent: () => boolean
  postMessage: (data: unknown) => void
  location: Record<string, string>
  ImageData: new (
    width: number,
    height: number,
  ) => { width: number; height: number; data: Uint8ClampedArray }
  WorkerGlobalScope: new () => object
  self: object
  [key: string]: unknown
}

const g = globalThis as unknown as WorkerGlobal

type Listener = (ev: unknown) => void

interface ListenerMap {
  message: Listener[]
  error: Listener[]
  messageerror: Listener[]
  [key: string]: Listener[]
}

const listeners: ListenerMap = {
  message: [],
  error: [],
  messageerror: [],
}

parentPort.on('message', data => {
  const ev = { data }
  for (const cb of listeners.message.slice()) {
    cb(ev)
  }
  if (g.onmessage) {
    g.onmessage(ev)
  }
})
parentPort.on('messageerror', err => {
  const ev = { error: err }
  for (const cb of listeners.error.slice()) {
    cb(ev)
  }
  if (g.onerror) {
    g.onerror(ev)
  }
})

g.addEventListener = (type, cb) => {
  ;(listeners[type] ??= []).push(cb)
}
g.removeEventListener = (type, cb) => {
  listeners[type] = (listeners[type] ?? []).filter(x => x !== cb)
}
g.dispatchEvent = () => true
g.postMessage = data => parentPort!.postMessage(data)
g.location = {
  origin: 'http://localhost',
  href: 'http://localhost/',
  protocol: 'http:',
  host: 'localhost',
  hostname: 'localhost',
  port: '',
  pathname: '/',
  search: '',
  hash: '',
}

class ImageDataPoly {
  width: number
  height: number
  data: Uint8ClampedArray

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.data = new Uint8ClampedArray(width * height * 4)
  }
}

if (is.undef(g.ImageData)) {
  g.ImageData = ImageDataPoly
}

class WorkerGlobalScope {}
g.WorkerGlobalScope = WorkerGlobalScope

// maplibre gates worker setup on `self instanceof WorkerGlobalScope`
const selfProxy = new Proxy(
  {},
  {
    get: (_t, p) => Reflect.get(globalThis, p),
    set: (_t, p, v) => {
      ;(globalThis as unknown as Record<string | symbol, unknown>)[p] = v
      return true
    },
    has: (_t, p) => p in globalThis,
  },
)
Object.setPrototypeOf(selfProxy, WorkerGlobalScope.prototype)
g.self = selfProxy

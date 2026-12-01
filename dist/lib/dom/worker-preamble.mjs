// Worker-side setup that emulates just enough of the Web Worker global
// scope for a browser worker bundle (e.g. maplibre-gl's worker script) to
// run inside a node worker_thread. This file is the first import of the
// generated worker entry that installWorkerShim() writes — the bundle's
// top-level code sees these globals before it runs.
// @ts-nocheck — intentionally overrides the worker's globals with looser
// shapes than the DOM lib types describe (that is the point of the file).
import { parentPort } from 'node:worker_threads'
if (!parentPort) {
  throw new Error('worker-preamble: not running in a worker thread')
}
const listeners = { message: [], error: [], messageerror: [] }
parentPort.on('message', data => {
  const ev = { data }
  for (const cb of listeners.message.slice()) {
    cb(ev)
  }
  if (globalThis.onmessage) {
    globalThis.onmessage(ev)
  }
})
parentPort.on('messageerror', err => {
  const ev = { error: err }
  for (const cb of listeners.error.slice()) {
    cb(ev)
  }
  if (globalThis.onerror) {
    globalThis.onerror(ev)
  }
})
globalThis.addEventListener = (type, cb) => {
  ;(listeners[type] ??= []).push(cb)
}
globalThis.removeEventListener = (type, cb) => {
  listeners[type] = (listeners[type] ?? []).filter(x => x !== cb)
}
globalThis.dispatchEvent = () => true
globalThis.postMessage = data => parentPort.postMessage(data)
globalThis.location = {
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
  constructor(width, height) {
    this.width = width
    this.height = height
    this.data = new Uint8ClampedArray(width * height * 4)
  }
}
if (typeof globalThis.ImageData === 'undefined') {
  globalThis.ImageData = ImageDataPoly
}
class WorkerGlobalScope {}
globalThis.WorkerGlobalScope = WorkerGlobalScope
// maplibre gates worker setup on `self instanceof WorkerGlobalScope`
const selfProxy = new Proxy(
  {},
  {
    get: (_t, p) => Reflect.get(globalThis, p),
    set: (_t, p, v) => {
      globalThis[p] = v
      return true
    },
    has: (_t, p) => p in globalThis,
  },
)
Object.setPrototypeOf(selfProxy, WorkerGlobalScope.prototype)
globalThis.self = selfProxy
//# sourceMappingURL=worker-preamble.mjs.map

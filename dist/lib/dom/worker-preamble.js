import { parentPort } from 'node:worker_threads';
import is from '@magic/types';
// Worker-side setup that emulates just enough of the Web Worker global
// scope for a browser worker bundle (e.g. maplibre-gl's worker script) to
// run inside a node worker_thread. This file is the first import of the
// generated worker entry that installWorkerShim() writes — the bundle's
// top-level code sees these globals before it runs.
if (!parentPort) {
    throw new Error('worker-preamble: not running in a worker thread');
}
const g = globalThis;
const listeners = {
    message: [],
    error: [],
    messageerror: [],
};
parentPort.on('message', data => {
    const ev = { data };
    for (const cb of listeners.message.slice()) {
        cb(ev);
    }
    if (g.onmessage) {
        g.onmessage(ev);
    }
});
parentPort.on('messageerror', err => {
    const ev = { error: err };
    for (const cb of listeners.error.slice()) {
        cb(ev);
    }
    if (g.onerror) {
        g.onerror(ev);
    }
});
g.addEventListener = (type, cb) => {
    ;
    (listeners[type] ??= []).push(cb);
};
g.removeEventListener = (type, cb) => {
    listeners[type] = (listeners[type] ?? []).filter(x => x !== cb);
};
g.dispatchEvent = () => true;
g.postMessage = data => parentPort.postMessage(data);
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
};
class ImageDataPoly {
    width;
    height;
    data;
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(width * height * 4);
    }
}
if (is.undef(g.ImageData)) {
    g.ImageData = ImageDataPoly;
}
class WorkerGlobalScope {
}
g.WorkerGlobalScope = WorkerGlobalScope;
// maplibre gates worker setup on `self instanceof WorkerGlobalScope`
const selfProxy = new Proxy({}, {
    get: (_t, p) => Reflect.get(globalThis, p),
    set: (_t, p, v) => {
        ;
        globalThis[p] = v;
        return true;
    },
    has: (_t, p) => p in globalThis,
});
Object.setPrototypeOf(selfProxy, WorkerGlobalScope.prototype);
g.self = selfProxy;
//# sourceMappingURL=worker-preamble.js.map
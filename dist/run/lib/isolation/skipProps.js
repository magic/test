/* ---------------------------------------------------------------------------
 * GlobalThis properties that are never captured into isolation snapshots.
 * Set for O(1) lookup instead of O(n) array includes.
 * -------------------------------------------------------------------------- */
import { SHARED_WINDOW_KEY, TIMER_STATE_KEY } from '../../../lib/dom/globals.js';
import { FAKE_WEBGPU_KEY } from '../../../lib/dom/webgpu.js';
export const skipProps = new Set([
    // Node/CommonJS built-ins
    'console',
    'process',
    'Buffer',
    'global',
    'globalThis',
    'window',
    'self',
    'setTimeout',
    'setInterval',
    'clearTimeout',
    'clearInterval',
    'setImmediate',
    'clearImmediate',
    '__dirname',
    '__filename',
    'require',
    'module',
    'exports',
    // Constructors and intrinsics
    'Array',
    'Object',
    'String',
    'Number',
    'Boolean',
    'Date',
    'RegExp',
    'Error',
    'TypeError',
    'ReferenceError',
    'SyntaxError',
    'RangeError',
    'Promise',
    'Symbol',
    'Map',
    'Set',
    'WeakMap',
    'WeakSet',
    'JSON',
    'Math',
    'Infinity',
    'NaN',
    'parseInt',
    'parseFloat',
    'isNaN',
    'isFinite',
    'decodeURI',
    'encodeURI',
    'decodeURIComponent',
    'encodeURIComponent',
    'escape',
    'unescape',
    // @magic/core globals (injected by maybeInjectMagic)
    'CHECK_PROPS',
    'modules',
    'actions',
    'effects',
    'helpers',
    'subscriptions',
    'lib',
    'renderToString',
    'compile',
    // DOM globals (from happy-dom, set by dom.ts)
    'document',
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
    // Typed arrays and buffers
    'ArrayBuffer',
    'DataView',
    'Int8Array',
    'Int16Array',
    'Int32Array',
    'Uint8Array',
    'Uint8ClampedArray',
    'Uint16Array',
    'Uint32Array',
    'Float32Array',
    'Float64Array',
    'BigInt64Array',
    'BigUint64Array',
    // Other built-ins
    'Reflect',
    'Proxy',
    'BigInt',
    'performance',
    // Method-only namespaces: deepClone turns them into {} (their values are
    // all functions, which JSON.stringify to undefined), and restoring that
    // over the real thing breaks later tests ("WebAssembly.Module is not a
    // constructor", broken Intl/Atomics/customElements). Never snapshot these.
    'WebAssembly',
    'Intl',
    'Atomics',
    'customElements',
    // The shared happy-dom window is process-wide state. Deep-cloning it
    // produces a broken shell (its internal WeakRefs become {}) that restore
    // would install over the real window.
    // String(...) of the symbols keeps skipProps a pure string set (symbol keys
    // are stringified when the snapshot is serialized).
    String(SHARED_WINDOW_KEY),
    // DDL runtime singleton (src/lib/svelte/compile/ddl.ts), held by the
    // 5s-watchdog test while other isolated tests run. The restore step that
    // deletes properties unknown to the snapshot used to remove it mid-test
    // (the rare "waiting: false" flake).
    '__DDL',
    // DOM timer tracking state (src/lib/dom/globals.ts) — runner infrastructure
    // (an AsyncLocalStorage + ID sets), not test state. Cloning it would
    // replace the live ALS with a dead plain object and break timer recording
    // (and every setTimeout) after a restore.
    String(TIMER_STATE_KEY),
    // The shared fake-WebGPU world (src/lib/dom/webgpu.ts): its members are
    // proxies whose METHODS deepClone drops (they cannot cross the postMessage
    // boundary). Restoring the method-less shell over the live world broke
    // every later gpu()/device() user in the worker ("d.createBuffer is not a
    // function") — the world must stay the one the worker built itself.
    String(FAKE_WEBGPU_KEY),
    // Additional globals that shouldn't be captured
    'Function',
    'eval',
    'WeakRef',
    'queueMicrotask',
    'FinalizationRegistry',
    'structuredClone',
    'atob',
    'btoa',
    'fetch',
    'DOMException',
]);
//# sourceMappingURL=skipProps.js.map
export const View = () => [
  h1({ id: 'lib' }, 'Utility Belt'),

  p(['@magic/test exports some utility functions', ' that make complex test workflows easier.']),

  h2({ id: 'lib-deep' }, 'deep'),

  p([
    'Exported from ',
    Link({ to: 'https://github.com/magic/deep', text: '@magic/deep' }),
    ', deep equality and comparison utilities.',
  ]),

  Pre(`
import { deep, is } from '@magic/test'

export default [
  {
    fn: () => ({ a: 1, b: 2 }),
    expect: deep.equal({ a: 1, b: 2 }),
    info: 'deep equals comparison',
  },
  {
    fn: () => ({ a: 1 }),
    expect: deep.different({ a: 2 }),
    info: 'deep different comparison',
  },
  {
    fn: () => ({ a: { b: 1 } }),
    expect: deep.equal({ a: { b: 1 } }),
    info: 'nested deep equality',
  },
]
`),

  p('Available functions:'),

  ul([
    li('deep.equal(a, b) - deep equality check (aliases: deep.equals, deep.eq)'),
    li('deep.different(a, b) - deep difference check (alias: deep.diff)'),
    li('deep.flatten(...arr) - flatten one level (items are shallow-copied)'),
    li('deep.loop(fn, ...items) - apply fn to one or many items (arrays walked recursively)'),
    li('deep.merge(o1, o2) - deep-merge objects/arrays'),
  ]),

  h2({ id: 'lib-fs' }, 'fs'),

  p([
    'Exported from ',
    Link({ to: 'https://github.com/magic/fs', text: '@magic/fs' }),
    ', file system utilities.',
  ]),

  Pre(`
import { fs } from '@magic/test'

export default [
  {
    fn: async () => {
      const content = await fs.readFile('./package.json', 'utf-8')
      return content.includes('name')
    },
    expect: true,
    info: 'read file content',
  },
]
`),

  p('Common methods:'),

  ul([
    li('fs.readFile(path, encoding) - read file content'),
    li('fs.writeFile(path, data) - write file content'),
    li('fs.exists(path) - check if file exists'),
    li('fs.mkdir(path, options) - create directory'),
    li('fs.rmdir(path) - remove directory'),
    li('fs.stat(path) - get file stats'),
    li('fs.readdir(path) - read directory contents'),
    li('Plus async versions in fs.promises'),
  ]),

  h2({ id: 'lib-curry' }, 'curry'),

  p([
    "splits a function's arguments into nested functions,",
    ' handy for shimming functions with lots of arguments.',
  ]),
  Pre(`
import { curry } from '@magic/test'

const compare = (a, b) => a === b
const curried = curry(compare)
const shimmed = curried('shimmed_value')

export default {
  fn: shimmed('shimmed_value'),
  expect: true,
  info: 'expect will be called with a and b and a will equal b',
}
`),

  h2({ id: 'lib-log' }, 'log'),

  p('log to test output, colors included.'),

  Pre(`
import { log } from '@magic/test'

log.info('Something happened')
log.success('All good')
log.warn('Heads up')
log.error('Something went wrong')
log.time('operation')
log.timeEnd('operation')
`),

  p('Supports multiple arguments:'),

  Pre(`
log.info('Testing', library, 'at version', version)
`),

  h2({ id: 'lib-vals' }, 'vals'),

  p([
    'JavaScript type constants for testing against any value.',
    ' Handy for fuzzing and property-based testing.',
  ]),

  Pre(`
import { vals, is } from '@magic/test'

export default [
  { fn: () => 'test', expect: is.string, info: 'test if value is a string' },
  { fn: () => vals.true, expect: true, info: 'boolean true value' },
  { fn: () => vals.email, expect: is.email, info: 'valid email format' },
  { fn: () => vals.error, expect: is.error, info: 'error instance' },
]
`),

  p('Available Constants:'),

  ul([
    li('Primitives: true, false, number, num, float, int, string, str'),
    li('Empty values: nil, undef, undefined, emptystr, emptyobject, emptyarray'),
    li('Collections: array, object, obj'),
    li('Time: date, time'),
    li('Errors: error, err'),
    li('Colors: rgb, rgba, hex3, hex6, hexa4, hexa8'),
    li('Other: func, truthy, falsy, email, regexp'),
  ]),

  h2({ id: 'lib-env' }, 'env'),

  p('check the environment, branch your tests on it.'),

  p('Available utilities:'),

  ul([
    li('isNodeProd - checks if NODE_ENV is set to production'),
    li('isNodeDev - checks if NODE_ENV is set to development'),
    li('isProd - checks if -p flag is passed to the CLI'),
    li('isVerbose - checks if MAGIC_TEST_VERBOSE=1 is set or -l flag is passed to the CLI'),
    li(
      'getErrorLength - returns error length limit from MAGIC_TEST_ERROR_LENGTH env var (0 = unlimited)',
    ),
    li(
      'isTimingEnabled - checks if slow-test timing output is enabled (MAGIC_TEST_TIMING=1 or -s/--slow/--timing)',
    ),
  ]),

  Pre(`
import { env, isProd, isTest, isDev } from '@magic/test'

export default [
  {
    fn: env.isNodeProd,
    expect: process.env.NODE_ENV === 'production',
    info: 'checks if NODE_ENV is production',
  },
  {
    fn: env.isNodeDev,
    expect: process.env.NODE_ENV === 'development',
    info: 'checks if NODE_ENV is development',
  },
  {
    fn: env.isProd,
    expect: process.argv.includes('-p'),
    info: 'checks if -p flag is passed',
  },
  {
    fn: env.isVerbose,
    expect: process.argv.includes('--verbose'),
    info: 'checks if -l/--verbose flag is passed (or MAGIC_TEST_VERBOSE=1)',
  },
  {
    fn: env.getErrorLength,
    expect: undefined,
    info: 'get error length limit (undefined until set)',
  },
]
`),

  h2({ id: 'lib-env-vars' }, 'Env vars'),

  p('environment variables read by @magic/test:'),

  ul([
    li('MAGIC_TEST_WORKERS — max parallel workers (same as --workers)'),
    li('MAGIC_TEST_VERBOSE — 1 = verbose output (same as -l)'),
    li('MAGIC_TEST_TIMING — 1 = slow-test timing output (same as -s / --slow / --timing)'),
    li('MAGIC_TEST_ERROR_LENGTH — error string limit, 0 = unlimited (same as --error-length)'),
    li('MAGIC_TEST_TIMEOUT — per-test timeout in ms (same as --timeout)'),
    li('MAGIC_TEST_SHARDING_SHARDS — same as --shards (env form)'),
    li('MAGIC_TEST_SHARDING_ID — same as --shard-id (env form, 0-indexed)'),
    li(
      'MAGIC_TEST_PATHS — same as -f/--filter/--files: JSON array, the run is restricted to these test files/dirs',
    ),
    li('MAGIC_TEST_EXCLUDE — same as -e/--exclude: JSON array of exclude patterns'),
    li(
      'MAGIC_TEST_DISCOVERY_TIMEOUT — per-file discovery/import budget in ms; an item that expires while other files are still loading is extended, not dropped',
    ),
    li(
      'MAGIC_TEST_STALL_TIMEOUT — abort the collection when no file completes for this long while files are in flight (default 90000)',
    ),
    li(
      'MAGIC_TEST_ALLOW_PARTIAL — 1 = run the suite even when test files failed to load (default: the run fails before any test runs)',
    ),
    li(
      'MAGIC_TEST_COLLECTION_CONCURRENCY — test-file import concurrency (default 4 × effective CPUs, clamped 4–50)',
    ),
    li('MAGIC_TEST_WORKER_MEM_MB — memory budget per worker for the auto worker cap (default 512)'),
    li(
      "MAGIC_TEST_MAX_OLD_SPACE_MB — --max-old-space-size for the child (default: derived from the cgroup memory limit, never raising Node's default)",
    ),
    li(
      'MAGIC_TEST_COMPILE_CONCURRENCY — svelte barrel-compile concurrency (default: effective CPUs, capped at 5)',
    ),
    li('MAGIC_TEST_REMOTE_TIMEOUT_MS — remote .ts fetch timeout in ms (default 30000)'),
    li('MAGIC_TEST_THREADPOOL_SIZE — sets UV_THREADPOOL_SIZE for the child (not auto-derived)'),
    li('MAGIC_TEST_CGROUP_ROOT — read cgroup limits from this directory instead of /sys/fs/cgroup'),
    li('MAGIC_TEST_ENV_INFO — 1 = print the one-line environment banner (also printed by -l / -s)'),
    li(
      'MAGIC_TEST_DDL — trace shared-compile waits: [DDL] lines are appended to node_modules/.magic-test-ddl.log (override with MAGIC_TEST_DDL_FILE) — never to stdout, so traces cannot pollute test output; the hold/release tracking stays for diagnostics',
    ),
    li(
      'MAGIC_TEST_FAILED_ONLY — 1 = silent except failures: failing suites, their fail blocks and the final summary only (same as --failed-only)',
    ),
    li('MAGIC_TEST_DEBUG — print import-resolution debug lines (e.g. $app shim resolution)'),
    li('MAGIC_TEST_WORKER_TIMEOUT_MS — worker round-trip backstop in ms'),
    li('MAGIC_TEST_NICE — CPU nice value 0-19 (same as --nice)'),
    li(
      'MAGIC_TEST_ADAPTIVE — 0 = disable adaptive worker throttling entirely (on CI only the host load-average branch is off; container pressure signals stay on)',
    ),
    li('MAGIC_TEST_WORKER_REUSE — 0 = one fresh worker per test'),
    li(
      'MAGIC_TEST_BROWSER — path to a Chrome/Chromium/Edge binary for browser: true tests (same as --browser; default: auto-discover)',
    ),
    li(
      'MAGIC_TEST_BROWSER_MISSING — what to do when no browser is found: fail (default) or skip (same as --browser-missing)',
    ),
    li('MAGIC_TEST_BROWSER_TIMEOUT — browser page timeout in ms (default 120000)'),
    li(
      'MAGIC_TEST_BROWSER_ARGS — whitespace-separated extra Chromium launch flags for browser: true tests (e.g. WebGPU headless: --enable-unsafe-webgpu --use-angle=swiftshader)',
    ),
    li(
      "MAGIC_TEST_BROWSER_ALIAS — ;-separated from=to specifier aliases for browser: true graphs (virtual modules like SvelteKit's $app/state → a stub file; * prefixes supported). Pairs win over the project vite config's resolve.alias, which browser tests read automatically (see MAGIC_TEST_RUN)",
    ),
    li(
      'MAGIC_TEST_RUN — set by the runner (in the browser-test worker) while the project vite config is imported for browser: true alias seeding — configs can check it to add test-only resolve.alias entries (e.g. mapping three to an engine host) without affecting vite dev/vite build',
    ),
    li(
      'MAGIC_TEST_BROWSER_DOWNLOAD — 1/true = auto-download a cached Chromium via @puppeteer/browsers when no browser is found (same as --browser-download; browser-less CI)',
    ),
    li(
      'MAGIC_TEST_BROWSER_CACHE — cache dir for downloaded browsers (default ~/.cache/magic-test-browsers); browsers already in this dir or the puppeteer cache (~/.cache/puppeteer / PUPPETEER_CACHE_DIR) are auto-detected — e.g. after npx puppeteer browsers install chromium',
    ),
    li(
      'MAGIC_TEST_LAZY_BARREL — 1 = point imports at node_modules svelte barrels at a minimal on-demand barrel containing only the imported components, instead of the whole eager graph (pure named imports only; anything uncertain falls back to eager)',
    ),
    li('MAGIC_TEST_COMPILE_CACHE — 0 = disable the persistent svelte/ts compile cache'),
    li(
      'MAGIC_TEST_CACHE_DIR — cwd-relative directory for compiled artifacts and the compile manifest (default node_modules/.magic-test-cache); point it outside node_modules so CI can cache it between jobs, it must stay inside the project',
    ),
    li(
      'MAGIC_TEST_CACHE_MAX_MB — ceiling for the whole cache dir (default 512, 0 disables); over the ceiling the oldest derived files are evicted after the run, files newer than the run are never evicted, t --cache reports the state',
    ),
    li('MAGIC_TEST_EAGER_DOM — accepted as a no-op (the DOM build is eager by default now)'),
    li(
      'MAGIC_TEST_LAZY_DOM — 1 = defer the DOM build to the first DOM access instead of building it at runner/worker start (default: eager)',
    ),
    li('MAGIC_TEST_SKIP_DTS_TESTS — 1 = skip the auto-generated .d.ts type tests'),
    li(
      'FN — comma/space/semicolon-separated list of test file names: a file that exports a single test object (not an array) only runs when its name (e.g. /yourFile.js) is in the list (debugging convenience; fn must be a function)',
    ),
    li('MAGIC_TEST_PREWARM — 0 = skip the pre-run component-graph prewarm'),
    li(
      'MAGIC_TEST_PREWARM_WORKERS — prewarm thread count (default: half the effective CPU count, capped at 4)',
    ),
    li('MAGIC_TEST_PREWARM_TIMEOUT_MS — prewarm budget in ms (default 120000)'),
    li('MAGIC_TEST_HTTP_REJECT_UNAUTHORIZED — false/0 = accept self-signed certificates'),
    li('MAGIC_TEST_VERBOSE_ERRORS — 1 = verbose error output'),
  ]),

  h3({ id: 'lib-env-constants' }, 'Environment Constants'),

  p('These boolean constants reflect the current NODE_ENV:'),

  Pre(`
import { isProd, isTest, isDev } from '@magic/test'

export default [
  { fn: isProd, expect: process.env.NODE_ENV === 'production' },
  { fn: isTest, expect: process.env.NODE_ENV === 'test' },
  { fn: isDev, expect: process.env.NODE_ENV === 'development' },
]
`),

  h2({ id: 'lib-promises' }, 'promises'),

  p([
    'wrap node callbacks and promises, try/catch handled for you.',
    ' resolves to the value, rejects with the error.',
  ]),
  Pre(`
import { promise, is } from '@magic/test'

export default [
  {
    fn: promise(cb => setTimeout(() => cb(null, true), 200)),
    expect: true,
    info: 'handle promises in a nice way',
  },
  {
    fn: promise(cb => setTimeout(() => cb(new Error('error')), 200)),
    expect: is.error,
    info: 'handle promise errors in a nice way',
  },
]
`),

  h2({ id: 'lib-http' }, 'http'),

  p('http/https requests from tests.'),

  Pre(`
import { http } from '@magic/test'

export default [
  {
    fn: http.get('https://api.example.com/data'),
    expect: { success: true },
    info: 'fetches data from API',
  },
  {
    fn: http.post('https://api.example.com/users', { name: 'John' }),
    expect: { id: 1, name: 'John' },
    info: 'creates a new user',
  },
  {
    fn: http.post('http://localhost:3000/data', 'raw string'),
    expect: 'raw string',
    info: 'posts raw string data',
  },
]
`),

  p('Error Handling:'),

  Pre(`
import { http, is } from '@magic/test'

export default [
  {
    fn: http.get('https://invalid-domain-that-does-not-exist.com'),
    expect: is.error,
    info: 'rejects on network error',
  },
  {
    fn: http.get('https://api.example.com/nonexistent'),
    expect: e => e.responseStatusCode === 404,
    info: 'non-2xx status codes reject with responseStatusCode',
  },
]
`),

  p('http handles for you:'),

  ul([
    li('Protocol detection (HTTP vs HTTPS)'),
    li('JSON parsing for responses with Content-Type: application/json'),
    li('Raw string returns for non-JSON responses'),
    li('any non-2xx status code rejects (the error has a responseStatusCode property)'),
    li(
      'rejectUnauthorized defaults to true — pass false (or set MAGIC_TEST_HTTP_REJECT_UNAUTHORIZED=false) for self-signed certificates',
    ),
  ]),

  h3({}, 'HttpOptions'),

  Pre(`
import type { HttpOptions } from '@magic/test'
`),

  p('| Option | Type | Default | Description |'),
  p('| ------ | ---- | ------- | ----------- |'),
  p('| timeout | number | 30000 | Request timeout in milliseconds |'),
  p('| rejectUnauthorized | boolean | true | Reject self-signed certs |'),
  p('| maxSize | number | - | Maximum response size in bytes |'),
  p('| requestOptions | RequestOptions | - | Additional request options |'),

  h2({ id: 'lib-trycatch' }, 'trycatch'),

  p('run a function and catch what it throws, without it bubbling into the runtime'),

  Pre(`
import { is, tryCatch } from '@magic/test'

const throwing = () => {
  throw new Error('oops')
}
const healthy = () => true

export default [
  {
    fn: tryCatch(throwing),
    expect: is.error,
    info: 'function throws an error',
  },
  {
    fn: tryCatch(healthy),
    expect: true,
    info: 'function does not throw',
  },
]
`),

  p(
    'pass the function, not the call — tryCatch(throwing) runs it inside the try/catch,',
    ' while tryCatch(throwing()) throws while building the test object.',
  ),

  h2({ id: 'lib-error' }, 'error'),

  p([
    're-exports ',
    Link({ to: 'https://github.com/magic/error', text: '@magic/error' }),
    ' — errors with optional names.',
  ]),

  Pre(`
import { error } from '@magic/test'

export default [
  {
    fn: () => error('Message', 'E_NAME'),
    expect: e => e.name === 'E_NAME' && e.message === 'Message',
    info: 'Errors have messages and (optional) names.',
  },
]
`),

  h2({ id: 'lib-mock' }, 'mock'),

  p('spies and mocks for functions.'),

  Pre(`
import { mock, tryCatch } from '@magic/test'

export default [
  {
    fn: () => {
      const spy = mock.fn()
      spy('arg1')
      return spy.calls.length === 1 && spy.calls[0][0] === 'arg1'
    },
    expect: true,
    info: 'mock.fn tracks call arguments',
  },
  {
    fn: () => {
      const spy = mock.fn().mockReturnValue('mocked')
      return spy() === 'mocked'
    },
    expect: true,
    info: 'mock.fn.mockReturnValue sets return value',
  },
  {
    fn: async () => {
      const spy = mock.fn().mockThrow(new Error('fail'))
      const caught = await tryCatch(spy)()
      return caught instanceof Error
    },
    expect: true,
    info: 'mock.fn.mockThrow works with tryCatch',
  },
  {
    fn: () => {
      const obj = { greet: () => 'hello' }
      const spy = mock.spy(obj, 'greet', () => 'world')
      const result = obj.greet()
      spy.mockRestore()
      return result === 'world' && obj.greet() === 'hello'
    },
    expect: true,
    info: 'mock.spy replaces and restores methods',
  },
]
`),

  h3({}, 'mock.fn properties'),

  ul([
    li('calls - Array of all call arguments'),
    li('returns - Array of all return values'),
    li('errors - Array of all thrown errors (null for non-throwing calls)'),
    li('callCount - Number of times called'),
  ]),

  h3({}, 'mock.fn methods'),

  ul([
    li('mockReturnValue(value) - Set return value (chainable)'),
    li('mockThrow(error) - Set error to throw (chainable)'),
    li('getCalls() - Get all call arguments'),
    li('getReturns() - Get all return values'),
    li('getErrors() - Get all thrown errors'),
  ]),

  h3({ id: 'lib-mock-log' }, 'mock.log'),

  p(
    'mock log calls for asserting on logging behavior: instead of writing to the console,',
    ' each call returns a boolean — whether that log call would run in the current environment',
  ),

  Pre(`
import { mock } from '@magic/test'

export default [
  { fn: mock.log.log('info'), expect: true, info: 'logs unless NODE_ENV=production' },
  { fn: mock.log.warn('warn'), expect: true, info: 'logs unless NODE_ENV=production' },
  { fn: mock.log.error('err'), expect: true, info: 'always logs' },
  { fn: mock.log.time('op'), expect: true, info: 'logs timing unless NODE_ENV=production' },
  { fn: mock.log.timeEnd('op'), expect: true, info: 'logs timing end unless NODE_ENV=production' },
]
`),

  h2({ id: 'lib-has' }, 'has'),

  p([
    'assert on object properties, array contents and strings,',
    ' without type annotations or stringifying.',
  ]),

  p([
    'Full documentation for every has.* check, including has.not, lives on the ',
    Link({ to: '/lib/has/' }, 'has page'),
    '.',
  ]),

  Pre(`
import { has, is } from '@magic/test'
`),

  h3({}, 'has.property(key, check)'),

  p('Check a single property. Accepts either a predicate or a literal value.'),

  Pre(`
// With predicate
{
  fn: () => getUser(),
  expect: has.property('name', is.string),
  info: 'user name is a string',
}

// With literal value (uses is.deep.equal)
{
  fn: () => getUser(),
  expect: has.property('age', 25),
  info: 'user age is 25',
}
`),

  h3({}, 'has.properties(spec)'),

  p('Check multiple properties. Mix predicates and literal values.'),

  Pre(`
{
  fn: () => getUser(),
  expect: has.properties({ name: is.string, age: is.num }),
  info: 'user has required properties',
}
`),

  h3({}, 'has.any(spec)'),

  p('Check at least one property matches. Accepts predicates or literals.'),

  Pre(`
{
  fn: () => parseResult(),
  expect: has.any({ error: is.error, data: is.object }),
  info: 'result has either error or data',
}
`),

  h3({}, 'has.nested(path, predicate)'),

  p('Check a nested property path.'),

  Pre(`
{
  fn: () => getData(),
  expect: has.nested('user.profile.name', is.string),
  info: 'deep nested property exists',
}
`),

  h3({}, 'has.string(substring)'),

  p('Check if value is a string containing substring.'),

  Pre(`
{
  fn: () => error.message,
  expect: has.string('failed to connect'),
  info: 'error message contains helpful context',
}
`),

  h3({}, 'has.start(prefixes)'),

  p('Check if string or number starts with every given prefix.'),

  h3({}, 'has.end(suffixes)'),

  p('Check if string or number ends with every given suffix.'),

  h3({}, 'has.key(keyName)'),

  p('Check if object has a specific key.'),

  h3({}, 'has.keys(keyNames[])'),

  p('Check if object has all specified keys.'),

  h3({}, 'has.includes(item)'),

  p('Check if array or string contains item (uses deep.equal for arrays).'),

  h3({}, 'has.oneOf(options[])'),

  p('Check if value equals one of the options (uses deep.equal).'),

  h3({}, 'has.matches(regex)'),

  p('Check if string matches regex pattern.'),

  h2({ id: 'lib-version' }, 'version'),

  p(['checks your exports against a spec you write,', ' so export changes make noise.']),

  p([
    'the spec uses ',
    Link({ to: 'https://github.com/magic/types', text: '@magic/types' }),
    ' — every type it exports is a valid spec string.',
  ]),

  Pre(`
import { version } from '@magic/test'

// import your lib as your codebase requires
// import * as lib from '../src/index.js'
// import lib from '../src/index.js

const spec = {
  stringValue: 'string',
  numberValue: 'number',

  objectValue: [
    'obj',
    {
      key: 'Willbechecked',
    },
  ],

  objectNoChildCheck: ['obj', false],
}

export default version(lib, spec)
`),

  p([
    "Using `['obj', false]` in a spec will test that the parent is an object",
    ' without checking the key/value pairs inside.',
  ]),

  h2({ id: 'lib-dom' }, 'DOM Environment'),

  p([
    '@magic/test automatically makes a DOM environment available in Node.js.',
    ' The happy-dom window is built eagerly at runner/worker start, before any test module runs,',
    ' so File/Blob/FormData brands never race the build; MAGIC_TEST_LAZY_DOM=1 defers it to the',
    ' first DOM access (plain non-DOM suites then pay no DOM cost).',
  ]),

  h3({}, 'Available globals'),

  ul([
    li('Core: document, window, self, navigator, location, history'),
    li('DOM types: Node, Element, HTMLElement, SVGElement, Document, DocumentFragment'),
    li(
      'Events: Event, CustomEvent, MouseEvent, KeyboardEvent, InputEvent, TouchEvent, PointerEvent, ErrorEvent, WheelEvent, FocusEvent, ProgressEvent, AnimationEvent, TransitionEvent, PopStateEvent, HashChangeEvent, UIEvent',
    ),
    li('Forms: FormData, File, FileList, Blob'),
    li('Networking: URL, URLSearchParams, XMLHttpRequest, fetch, WebSocket'),
    li(
      "Messaging: MessageChannel, MessagePort — the polyfilled MessagePort has no Node-style unref(); an open, ref'd port keeps the runner's event loop alive, so unref or close ports by the end of a test",
    ),
    li('Storage: Storage, sessionStorage, localStorage'),
    li('Observers: MutationObserver, IntersectionObserver, ResizeObserver'),
    li('File APIs: FileReader, AbortController, AbortSignal'),
    li('Streams: ReadableStream, WritableStream, TransformStream'),
    li('Misc: DOMParser, XMLSerializer, TextEncoder, TextDecoder, atob, btoa, ImageData'),
    li(
      'Bare globals for libraries (read without a window. prefix by maplibre-gl / Svelte transitions): devicePixelRatio, matchMedia, getComputedStyle',
    ),
    li('Timers: setTimeout, setInterval, requestAnimationFrame'),
  ]),

  h3({}, 'DOM Utilities'),

  Pre(`
import { initDOM, getDocument, getWindow } from '@magic/test'

// Get the document and window instances
const doc = getDocument()
const win = getWindow()

// Manually re-initialize if needed
initDOM()
`),

  h3({}, 'Canvas/Image Polyfills'),

  ul([
    li('new Image() - Parses PNG data URLs to extract dimensions'),
    li('canvas.getContext("2d") - Returns node-canvas context'),
    li('canvas.toDataURL() - Serializes canvas to data URL (via node-canvas)'),
    li(
      'canvas.toBlob(cb, [mime], [quality]) - Rasterizes via node-canvas and delivers a real Blob (happy-dom hands back an empty one); works on a canvas that never had a context',
    ),
  ]),

  h3({}, 'MapLibre / WebGL + Worker Shims'),

  p([
    'happy-dom has no WebGL and no Web Workers. ',
    'initMaplibre makes a real maplibre-gl Map constructible in the test DOM — a fake GL context plus a worker polyfill that runs the project’s maplibre worker bundle in a node:worker_threads thread:',
  ]),

  Pre(`
import { initMaplibre } from '@magic/test'

initMaplibre({
  workerBundle: require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs'),
})
`),

  ul([
    li(
      'initWebGL() - patches canvas.getContext("webgl2" | "webgl") to return a fake context: satisfies maplibre’s capability probes, every other GL call is a no-op (Proxy). createFakeWebGL2Context(canvas) exposes the factory directly.',
    ),
    li(
      'initImageBitmap() - installs a globalThis.ImageBitmap stub when undefined. three/webgpu references the class unguarded during texture upload (TextureNode._getFlipYUniform instanceof check); needed for WebGPURenderer-on-WebGL-backend tests. Opt-in: stubbing a global constructor changes instanceof semantics, so it is not part of initWebGL.',
    ),
    li(
      'initFakeXR() - installs a minimal globalThis.XRWebGLLayer (null framebuffer, 256×256, ignoreDepthValues) for three.js WebXR paths. Opt-in.',
    ),
    li(
      'initWorkerShim(workerBundlePath) - installs a globalThis.Worker backed by node:worker_threads; every new Worker(url) runs workerBundlePath inside an emulated Web Worker scope (the worker entry is generated once per bundle in os.tmpdir()). No-op when a Worker global already exists.',
    ),
    li(
      'initMaplibre({ workerBundle }) - both of the above in one call; workerBundle is the absolute path to the project’s maplibre-gl worker bundle, e.g. require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs").',
    ),
  ]),

  h3({}, 'WebGPU'),

  p([
    'initWebGPU() patches navigator.gpu and canvas.getContext("webgpu") with a fake WebGPU API',
    ' (adapter/device/queue, buffers, textures, encoders — unimplemented calls are no-ops), so renderers',
    ' like three.js’ WebGPURenderer construct and run their draw paths in the test DOM.',
    ' Rendering produces no pixels; the fake exists for exercising construction and pipeline-creation code.',
    ' createFakeWebGPUAdapter/Device/Queue, createFakeGPUCanvasContext and getSharedFakeWebGPU expose the pieces directly.',
  ]),

  h3({}, 'Web Audio'),

  p([
    'initFakeAudio({ timeDomainFill?, frequencyFill? }) installs a fake AudioContext on window.AudioContext,',
    ' window.webkitAudioContext and globalThis.AudioContext (happy-dom ships no Web Audio): gain/analyser/',
    ' buffer-source/compressor/panner/media-source node construction, decodeAudioData, suspend/resume/close.',
    ' The analyser feeds stable byte values so audio-reactive code can be asserted on — fills default to 128',
    ' and a second call with new opts retunes them without reinstalling (128 is “silence” for time-domain',
    ' data but “mid-loud” for frequency data). Opt-in: never installed automatically.',
  ]),

  h3({}, 'Frame loops'),

  p([
    'happy-dom implements requestAnimationFrame with setImmediate, so any rAF-driven loop (render loops,',
    ' three.js WebGLAnimation, app-level frame loops) keeps firing between and after tests. freezeRaf()',
    ' replaces requestAnimationFrame/cancelAnimationFrame with no-ops on both globalThis and the window',
    ' (three.js captures self as its rAF context); already-queued frames still fire once. unfreezeRaf()',
    ' restores the originals — use the pair: a permanent freeze deadlocks sibling suites that await a frame.',
  ]),
]

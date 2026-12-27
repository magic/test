---
name: magic-test
description: >
  Skill for writing and debugging tests with @magic/test
  (the `t` CLI: `npx t` / `npx t -p` / `npx t -e <file>`).
  Invoked when adding/fixing/triaging tests in a project that has
  @magic/test in dependencies, or when `t` runner, `satisfies Test[]`,
  or `@magic/test` coverage tables are mentioned.
---

# magic-test — clanker-facing specification

## Trigger conditions

- Project has `@magic/test` in `package.json` dependencies
- User mentions `t` runner (`npx t`, `npx t -p`, `npx t -e <file>`)
- User mentions `satisfies Test[]` or `@magic/test` coverage tables
- Task touches test files under `test/`

## Commands

| Command                                    | Purpose                                                                                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run test`                             | project's test task                                                                                                                                                                                    |
| `npx t`                                    | all tests, dev/coverage mode, oxc-parser                                                                                                                                                               |
| `npx t -p`                                 | all tests, `NODE_ENV=production`, faster; stale `node_modules/.magic-test-cache` can mask breakage                                                                                                     |
| `npx t -p --failed-only`                   | only failing suites + fail blocks (no pass lines, no coverage table; aliases `--failures-only`, `--failed`, `--fail`; pair with `--error-length 0` for untruncated strings) — use in agent error loops |
| `npx t -p -f <path>`                       | only tests under `<path>` (file or dir under `test/`, repeatable = union); skips .d.ts suites; via npm use `npm run test -- -f <path>` (npm swallows option-like args without `--`)                    |
| `npx t -e <file>`                          | dev mode; excludes `<file>` from coverage; full per-file coverage table                                                                                                                                |
| `MAGIC_TEST_VERBOSE_ERRORS=1 npx t -e ...` | full import error stacks during collection                                                                                                                                                             |

## Test file format

```ts
import type { Test } from '@magic/test'

import { fnUnderTest } from '../../src/lib/thing.js' // .js extension for .ts sources

export default [
  {
    fn: () => fnUnderTest('x'),
    expect: 'x-y',
    info: 'description',
  },
] satisfies Test[]
```

Rules:

- Files under `test/`, discovered recursively
- Never `index.ts` / `index.js` — collector imports index as-is, silently skips siblings
- End with `] satisfies Test[]` on own line
- `import type { Test } from '@magic/test'` — type-only, erased

## expect semantics

`fn` return value compared vs `expect`:

| `expect` type        | behavior                                                                  |
| -------------------- | ------------------------------------------------------------------------- |
| function             | called as `expect(result)`; passes when returns `true` (or result itself) |
| array                | every entry must pass                                                     |
| `true` / `false`     | strict `===`                                                              |
| `null` / `undefined` | exact match                                                               |
| string / number      | strict `===`                                                              |
| plain object         | deep equality only — no nested predicates                                 |
| other same-type      | deep equal                                                                |
| different type       | fail                                                                      |

`expect` runs in own scope — sees only what `fn` returned. `fn` may return value or promise (promises awaited).

`is.*` predicates (from `@magic/types`):
`is.str`, `is.num`, `is.int`, `is.bool`, `is.null`, `is.undef`, `is.obj`, `is.arr`, `is.function`, `is.instance(e, Type)`, `is.error`, `is.objectNative`, `is.deep.equal`

`has.*` predicates (from `@magic/test`):
`has.property(key, check)`, `has.properties(spec)`, `has.any(spec)`, `has.nested('a.b', check)`, `has.string(...substrings)`, `has.at(i, check)`, `has.key(name)`, `has.keys(names)`, `has.includes`, `has.oneOf`, `has.matches(regex)`

## Anti-patterns → correct patterns

Anti: `{ fn: () => f() === 'x', expect: true }`
Correct: `{ fn: () => f(), expect: 'x' }`

Anti: `{ fn: () => { const o = f(); return o.key === 'v' }, expect: true }`
Correct: `{ fn: () => f(), expect: { key: 'v' } }` or `{ fn: () => f(), expect: (v) => has.properties(v, { key: 'v' }) }` or `{ fn: () => f(), expect: [is.obj, has.property('count', is.int)] }`

## Svelte component tests

```ts
import type { Test } from '@magic/test'
import { createSnippet, tick } from '@magic/test/svelte'

export default [
  {
    component: 'src/lib/components/Foo.svelte', // path relative to project root
    props: { label: 'hi', children: createSnippet('child content') },
    fn: async ({ target }: { target: HTMLElement }) => {
      await tick() // after every Svelte state mutation
      return { text: target.textContent ?? '', hasBtn: !!target.querySelector('button') }
    },
    expect: (v: { text: string }) => v.text.includes('hi'),
  },
] satisfies Test[]
```

Rules:

- Never add `before`/`after` hooks to component tests — hooks route to isolated-worker path where components never mount (`fn` receives `{}`)
- Component test bodies serialized (mount → fn → unmount holds mutex); plain tests in same file parallel
- `createSnippet(string)` renders HTML as single root element. `createRawSnippet` inserts only first child.
- Svelte 5 delegates same-type events to common ancestor (2+ elements with same event type) — dispatch synthetic events with `{ bubbles: true }`
- Snippet props need `createSnippet` — plain arrow function not a snippet

Global state mutation inside component tests:

- Capture original in `fn`, restore in `finally`, `await tick()` after each mutation
- Do not swap global store reference — other tests' effects hold it
- Restore to exact original value (`undefined` !== `null`)

Per-file promise-chain lock for serializing global singletons:

```ts
let chain: Promise<unknown> = Promise.resolve()
const lock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}
// usage: fn: ({ target }) => lock(async () => { ... })
```

## Browser Tests

Mark a test or suite with `browser: true` to run it in a REAL headless browser
(Chromium → Chrome → Edge over CDP) instead of node — for things the fake env
can't do: real WebGPU/WGSL validation (Dawn), real codecs, real layout.

```ts
import type { Test } from '@magic/test'

export default [
  {
    tests: [
      {
        fn: async () => {
          const adapter = await navigator.gpu.requestAdapter()
          return adapter !== null
        },
        expect: true,
        info: 'WebGPU adapter available',
      },
    ],
    browser: true,
  },
] satisfies Test[]
```

Rules:

- Resolution: a node's own `browser` wins, else the nearest ancestor suite's value; a file with browser leaves is SPLIT — node leaves run on node, browser leaves in the browser
- Browser phase runs concurrently with node suites (dedicated worker thread), results merge after node output; files run in parallel pages (bounded pool, default 8)
- Supported: nested suites, `beforeAll`/`afterAll`/`beforeEach`/`afterEach`, per-test `before`/`after`, `runs`, per-test `timeout`. NOT supported: `component` (explicit error — Svelte component tests are node-only), `__isolate` (warns once, then runs)
- Tests within a file run SEQUENTIALLY; share state via a lazily-memoized promise at module level (e.g. one `WebGPURenderer` for the whole file)
- Browser discovery: PATH, common install locations, puppeteer/magic-test download caches; each candidate validated with `--version`. No browser: run fails loudly — `MAGIC_TEST_BROWSER_MISSING=skip` to skip instead, `--browser-download` / `MAGIC_TEST_BROWSER_DOWNLOAD=1` to auto-download a cached Chromium
- `MAGIC_TEST_BROWSER=<path>` (or `--browser`) pins the binary; `MAGIC_TEST_BROWSER_TIMEOUT` sets the page timeout (default 120000 ms)
- Extra Chromium launch flags: `MAGIC_TEST_BROWSER_ARGS="--enable-unsafe-webgpu --use-angle=swiftshader"` (whitespace-separated) — REQUIRED for headless WebGPU
- Virtual modules with no file on disk (SvelteKit's `$app/state`, build defines): `MAGIC_TEST_BROWSER_ALIAS='$app/state=./build/stubs/app-state.js'` — `;`-separated `from=to` pairs, `*` prefix patterns, target = path (cwd-relative) or bare specifier; checked before every other rule
- The runner builds the file's import graph itself (static imports, `#` aliases, dynamic `import()` with string literals), transpiles TS on the fly, serves it on an ephemeral loopback server, opens a page and polls for results; node builtins and non-JS assets in the graph fail loudly before the browser loads
- Headless canvas swap-chain submission can drop the WebGPU instance — render to a `WebGLRenderTarget` + `readRenderTargetPixelsAsync` instead of the canvas
- V8 coverage from the browser flows through the same coverage pipeline as node

Example: engine TSL validation (`arm/engine` `test/three/materials/webgpuValidation.ts`) — every TSL material compiled + rendered on real Dawn, failing on `device.onuncapturederror`; script wiring:

```json
"test": "cross-env MAGIC_TEST_BROWSER_ARGS='--enable-unsafe-webgpu --use-angle=swiftshader' MAGIC_TEST_BROWSER_ALIAS='\\$app/state=build/stubs/app-state.js' t -e src/static -e dev-bundle"
```

(Note the `\\$` — cross-env resolves `$VAR` inside values; `\$` escapes it.)

## Execution model

- Plain tests in a file run parallel on main thread; share module state
- Build scaffolding inside `fn` (local maps/state), never at module top
- Make initial state assertions order-independent (clear first, then assert behavior)
- `before`/`after` hooks, `component` tests, fixed ports, or shared-file usage flip suite to worker strategy
- Each fresh worker re-imports entire module graph (~5–10s). Prefer unhooked tests with safe state over hooks
- Static regex looks for `globalThis|window|global|self|process.env` in test source to decide isolation — mentioning these can flip suite to workers unexpectedly

## Environment facts (happy-dom + node)

| Fact                                                                              | Constraint / workaround                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No native WebGL                                                                   | `initMaplibre({ workerBundle })` installs fake WebGL2 + `node:worker_threads` Worker — maplibre-gl `Map` constructible (pass `require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')`); `initWebGL()` patches canvas.getContext, `initWorkerShim(workerBundlePath)` runs the worker bundle in an emulated Web Worker scope (no-op when a `Worker` global already exists). `initImageBitmap()` stubs global `ImageBitmap` (three/webgpu `TextureNode._getFlipYUniform` touches it unguarded — needed for WebGPURenderer-on-WebGL-backend), `initFakeXR()` stubs `XRWebGLLayer`. |
| No Web Audio                                                                      | `initFakeAudio({ timeDomainFill?, frequencyFill? })` installs fake `AudioContext` (+ `webkitAudioContext`) on window/globalThis; analyser fills default to 128, retune by calling again with new opts. Opt-in.                                                                                                                                                                                                                                                                                                                                                                     |
| rAF-driven render loops survive tests                                             | happy-dom rAF is `setImmediate`-based — loops keep firing between/after tests. `freezeRaf()` no-ops rAF on globalThis + window, `unfreezeRaf()` restores (use the pair: a permanent freeze deadlocks suites awaiting a frame). Tests that freeze need `__isolate: true` in array form so they run in an isolated worker.                                                                                                                                                                                                                                                           |
| No indexedDB                                                                      | Only guard branches of storage code testable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `WheelEvent` (and other DOM events)                                               | Defined on `globalThis` by `initDOM` (0.3.64+); older versions: `(window as any).WheelEvent` or `Object.assign(new Event('wheel', {...}), {deltaY})`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `new Request(...)` strips headers                                                 | Strips `origin`, `referer` — pass fake request object with manual `headers.get`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| FileReader                                                                        | Read result from `event.target.result`, not `event.result`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Canvas 2d, IntersectionObserver, WebSocket, KeyboardEvent/PointerEvent/MouseEvent | Supported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Remote network calls                                                              | May hang ~30s — point SDK base URLs at dead port `http://127.0.0.1:9` for instant refused failures                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| SvelteKit `error(status, message)`                                                | Throws `HttpError` with `.status` — catch and assert `.status`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## SvelteKit patterns

### load functions

```ts
const mockFetch =
  (payload: unknown, status = 200) =>
  async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    })

{
  fn: async () =>
    load({
      fetch: mockFetch({ items: [] }),
      url: { pathname: '/x/', searchParams: new URLSearchParams() },
      params: { id: '1' },
      parent: async () => ({}),
      data: {},
    } as never),
  expect: (v: { existing?: unknown }) => is.obj(v),
}
```

### Handle (middleware) functions

Handle receives `({ event, resolve })`, not the event:

```ts
const makeCtx = (over: Record<string, unknown> = {}) => {
  const event = { route: { id: '/x' }, locals: {}, ...over }
  const resolve = async (e: unknown) => ({ resolved: e })
  return { event, resolve }
}
// await handle({ event, resolve })
```

## Fake object patterns

Match exact API surface code under test touches; add methods as `TypeError`s reveal them.

Three.js editor fake:

```ts
const makeEditor = () => {
  const scene = new THREE.Scene()
  const sceneHelpers = new THREE.Group()
  const calls: Record<string, unknown[]> = { setKey: [], highlight: [] }
  const editor = {
    scene,
    sceneHelpers,
    config: {
      setKey: (k: string, v: unknown) => calls.setKey.push([k, v]),
      getKey: () => undefined,
    },
    utils: { formatNumber: (n: number) => String(Math.round(n)) },
    selectById: () => undefined,
    focusById: () => undefined,
    execute: () => undefined,
    addObject: (o: THREE.Object3D) => scene.add(o),
    getObjectMaterial: () => null,
    objectByUuid: (id: string) => scene.getObjectByProperty('uuid', id) ?? null,
    markReconciled: () => undefined,
    getReconcileBaseline: () => undefined,
    ARMInitDone: true,
    ARMAssets: [],
    videoMaterials: {
      setVideoTexture: () => {},
      getAddCommand: () => null,
      getRemoveCommand: () => null,
    },
    _calls: calls,
  }
  return editor
}
```

Rules:

- Fake editors for commands need `objectByUuid` (Map-backed) and real `scene` for `add`/`remove`
- Command `type` field = full class name (`SetMaterialColorCommand`) for `fromJSON` reconstruction
- Svelte store snapshot: `JSON.stringify`, mutate, restore with `Object.assign(store, JSON.parse(snapshot))` in `finally`. Do not swap global store reference.
- `instanceof`-checked values with strict constructor: `Object.assign(Object.create(SomeClass.prototype), { ...fields })`

## Debugging actions

| Symptom                                                             | Action                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `got: "undefined"`                                                  | `fn` threw or timed out. Read `E_TEST_FN` block above fail line for error + stack                                                                                                                                                                                                                   |
| Truncated stack                                                     | Write stack from inside test: `fs.writeFileSync('/tmp/err.txt', e.stack)`                                                                                                                                                                                                                           |
| `ReferenceError: X is not defined` in catch                         | `X` declared inside `try` (block scope); catch is outside scope                                                                                                                                                                                                                                     |
| New test file breaks other files' tests                             | Bisect imports: move file out of `test/`, re-run, add imports one by one                                                                                                                                                                                                                            |
| Static import of SvelteKit server module in component-test file     | Replace with dynamic `await import(...)` inside `fn`                                                                                                                                                                                                                                                |
| Cross-file component-test breakage                                  | Search all test files for same Svelte store assignments; audit save/restore pairs                                                                                                                                                                                                                   |
| Flaky collection / fewer tests than expected                        | Compare `Found N tests across M files` against the expected file count. M < expected = files were dropped: raise `MAGIC_TEST_DISCOVERY_TIMEOUT` and lower `MAGIC_TEST_COLLECTION_CONCURRENCY` / `MAGIC_TEST_WORKERS` (check the `env:` banner for the detected cpus/memory). Re-run only after that |
| `Task timeout for: [object Object]` / `failed to load (continuing)` | Old @magic/test (<0.3.66): collection dropped test files silently and still exited 0. Upgrade; meanwhile verify `Found N tests across M files` every run                                                                                                                                            |
| `Timed out after …: <file>` / `Collection stalled: …`               | Named now: the message says whether the process burned CPU (queued/CPU-bound → raise `MAGIC_TEST_DISCOVERY_TIMEOUT`) or was blocked (hung import → bisect that file with `-f`)                                                                                                                      |
| Flaky test results                                                  | Run suite 2–3 times; if passes sometimes, look for shared state touched by parallel tests                                                                                                                                                                                                           |
| `npm run test` passes but `npx t -p` fails (or vice versa)          | Compare modes; `-p` hides parse-level breakage via stale `.magic-test-cache`                                                                                                                                                                                                                        |
| Unclear framework behavior                                          | Read installed source in `node_modules/@magic/test/`: `README.md`, `dist/lib/svelte/*`, `dist/bin/lib/readRecursive.js`, `dist/run/lib/*`                                                                                                                                                           |
| Need clean failure output for an LLM to fix                         | `--failed-only`: only failing suites + fail blocks (pair with `--error-length 0` for untruncated strings); `[DDL]` compile traces never touch stdout (`MAGIC_TEST_DDL=1` appends to `node_modules/.magic-test-ddl.log`)                                                                             |

## Collection checks

After every run verify `Found N tests across M files` against the expected file/test count. A low count means test files were dropped — that is a real failure, not noise: `@magic/test` ≥0.3.66 exits 1 in that case, older versions exit 0 and publish a package that was barely tested. Fix it by sizing the run to the machine (`MAGIC_TEST_DISCOVERY_TIMEOUT`, `MAGIC_TEST_COLLECTION_CONCURRENCY`, `MAGIC_TEST_WORKERS`; read the `env:` banner from `-l`), not by re-running. Clear `node_modules/.magic-test-cache` only after a permanent fix.

## Environment detection

`@magic/test` reads the cgroup CPU quota / cpuset and the memory limit, because `os.availableParallelism()` and `os.loadavg()` report the **host** inside a container. Worker count, import concurrency, prewarm threads and the wall-clock budgets all follow the detected values; an explicit env var always wins. Print what was detected with `-l`, `-s` or `MAGIC_TEST_ENV_INFO=1` before tuning anything by hand.

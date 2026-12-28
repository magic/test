### Changelog

#### 0.3.77

- feat(browser): browser tests read the project vite config's `resolve.alias` — the browser graph resolver seeds the SAME alias stack the node-side loader uses (`loadViteAliases` → `normalizeAlias`, RegExp + exact + `find/`-prefix finds, path/URL/bare targets) before building any graph, so workspace aliases and engine-host mappings (e.g. `three` → `http://localhost:8006/three.js`) work with no `MAGIC_TEST_BROWSER_ALIAS` plumbing; `MAGIC_TEST_BROWSER_ALIAS` pairs are still checked first and win (escape hatch); the runner sets `MAGIC_TEST_RUN=1` (thread-local) around the config import so configs can add test-only aliases without affecting `vite dev`/`vite build`

#### 0.3.76

- feat(browser): remote `http(s)://` modules in the browser graph — `resolveSpecifier` passes URL specifiers through as `{ url }` (the browser fetches them directly, the graph walk never touches disk), and `MAGIC_TEST_BROWSER_ALIAS` accepts URL targets (exact or `*` prefix), so bare specifiers can be aliased to remote modules: `MAGIC_TEST_BROWSER_ALIAS='three=http://localhost:8006/three.js;three/addons/*=http://localhost:8006/addons/*'` gives browser tests the SAME module instance the app loads from a remote host (URL identity), instead of a second node_modules copy

#### 0.3.75

- fix(browser): the import graph walk skips type-only declarations — `getImportSpecifiers` collected every module-source node without checking `importKind`/`exportKind`, so `import type { Test } from '@magic/test'` followed the package index into node builtins ("node builtin node:fs cannot run in a browser") and EVERY test file with a type import (the documented format) failed the browser phase; declaration-level type marks are now skipped in the browser resolver (same rule the svelte compile extractors already applied in 0.3.73)
- fix(browser): specifier resolution is genuinely importer-relative — the old `resolveSpecifier` used `import.meta.resolve(spec, parent)`, but synchronous Node IGNORES the parent argument (the package context is always the calling module's), so every consumer's own `#` aliases and dependency versions misresolved through @magic/test's package; the resolver now implements the walk itself: `#` aliases match the importer's nearest package.json `imports`, bare specifiers walk node_modules up from the importer with `exports` conditions (browser/import/module/default) — pinned by fixture tests from outside the package
- feat(browser): `MAGIC_TEST_BROWSER_ALIAS` — `;`-separated `from=to` specifier aliases for browser graphs (exact or `*` prefix; target = path or bare specifier resolved from the cwd), checked before every other rule; the escape hatch for virtual modules like SvelteKit's `$app/state` that have no file on disk
- feat(browser): `MAGIC_TEST_BROWSER_ARGS` — whitespace-separated extra Chromium launch flags for `browser: true` tests (programmatic `options.args` still wins); headless WebGPU now works: `MAGIC_TEST_BROWSER_ARGS="--enable-unsafe-webgpu --use-angle=swiftshader"`

#### 0.3.74

- feat(browser): the browser phase runs CONCURRENTLY with the node suites — `run()` starts the browser phase up front instead of waiting for all node suites to finish, in a dedicated worker thread (`browserWorker.ts`, spawned via `runBrowserFilesInWorker`). In-process concurrency was not possible: the CDP driver swaps `globalThis.Event`/`WebSocket`/`queueMicrotask` to the pristine Node values for the browser's lifetime, while happy-dom-based suites install their own globals over `globalThis` at any moment — overlapped in one thread, undici's WebSocket then constructs its events with happy-dom's `Event` and fails Node's brand check (an uncaught TypeError killed the run), and DOM suites would have observed the swapped values; a worker thread's `globalThis` is immune in both directions. Results still merge/print after the node suites settle, so the output order stays deterministic (node first, browser second); worker deaths come back as `outcome.error` like the runner's own contract, and the abort path awaits the in-flight phase so Chromium gets closed; pinned by a browser-less worker round-trip test (`test/run/browser/workerRunner.ts`)
- feat(browser): downloaded-browser caches are discovered, and the opt-in auto-download is wired into the runner — `resolveBrowser` now also scans the puppeteer cache (`~/.cache/puppeteer` / `$PUPPETEER_CACHE_DIR`) and the magic-test cache (`~/.cache/magic-test-browsers` / `$MAGIC_TEST_BROWSER_CACHE`) for already-downloaded browsers (hash-agnostic `<browser>/<buildId>/<platform>/…` walk, known exe names with the executable bit, still validated with `--version`; system browsers still win, the result carries `source: 'downloaded'`) — so `npx puppeteer browsers install chromium` just works, no path juggling; the runner's no-browser branch now honours `--browser-download` / `MAGIC_TEST_BROWSER_DOWNLOAD=1` and downloads a cached Chromium instead of failing (the opt-in existed in `install.ts` but was never wired — and `--browser-download` itself was documented but did not exist as a CLI flag; it now does, setting the env like its sibling browser flags); the missing-browser error/skip messages name every concrete fix (system install, the npx puppeteer command, auto-download, `--browser <path>`, skip policy)
- deps: update
- fix(coverage): treat dotted names as V8 inference — V8 invents call-site names for anonymous callbacks (`ws.addEventListener.once`, promise `.then` chains), and the same inferred name repeats across distinct listeners, so a hit/miss pair within the drift window looked exactly like stale-build merge drift on a fresh build; a real identifier can never contain a dot, so dotted names are excluded from twin matching — supersedes the narrow addEventListener-only exclusion, which shipped in no published version
- refactor: guards in runners, probes, walkers — typeof/instanceof checks replaced with `is.*` guards (~50 sites), `countTests`/`convertSuite` narrow via guards (the `TestObject` casts are gone), `walkTests` takes `unknown` (retires a `@ts-expect-error` in tests)
- refactor(dom): type-checked fake descriptors and shim cleanup — webgpu/audio/image descriptor fields are read through `is.*` helpers and the shared-state slots sit behind shape guards; the `$app` shims' callbacks are typed with the object handlers actually receive (`BeforeNavigate`); timer IDs get honest union types instead of `as never`
- refactor: validate untrusted data at parse/IPC boundaries — cache manifests, lock records, bridge + dts worker results, package.json exports and run summaries are shape-checked before use, so corrupt files route into the existing fallbacks instead of masquerading as typed data; `BridgeTask` becomes a discriminated union (the worker narrows fields from `msg.type`)
- refactor(browser): sound types in runtime, CDP, runner — `BrowserTestResult` aliases `TestResult` (type-only import, erased at transpile) so the JSON round-trip shape is compiler-enforced; wire values (targetId, sessionId, results) are validated instead of cast; `normalizeResults` takes `unknown[]` and guards every field
- refactor(types): shared guards + degenerate unions — new dependency-free `guards.ts` (`isObj`/`isArr`/`isFn`) so browser-served modules can use them (`is.array` widens to `any[]`, `isArr` does not); `() => unknown | Promise<unknown>` collapses to `unknown` — `CleanupFunction`/`SuiteHook` now state that plainly
- fix(svelte): unmount in mountErrors — a leaked svelte mutex deadlocked `t --native`
- feat(browser): the `--native` runner runs `browser: true` tests in real Chromium — `processFile` partitions each file's collection (`partitionCollection`), only node leaves convert to node:test items, and files with browser leaves are recorded; during registration `runBrowserFiles` executes every browser file in Chromium ONCE and each browser `TestResult` becomes a node:test `it()` asserting its already-known outcome (name = info, else the cleaned fn source; a failure re-throws Expected/Got exactly like the node runner), harness-level failure becomes one failing case, the skip policy registers nothing; the browser machinery is lazy-imported (loaded only when a browser file exists) and only the default export is routed (named exports stay node-side, mirroring the unit runner)
- refactor(browser): drop the Buffer shim — @magic/types 0.1.44 makes `is.deep.equal` compare binary data via `isArrayBufferView` (ArrayBuffer.isView — no Node global needed), so the runtime's `globalThis.Buffer` shim is gone; the browserLive typed-array test now guards the behavior end-to-end in real Chromium and pins the dependency version
- fix(browser): the Buffer shim compared typed arrays content-sensitively — `isBuffer: () => false` didn't just skip buffer comparison, it let Buffer/Uint8Array fall through to the final `typeof a === typeof b` check, so TWO DIFFERENT VIEWS COMPARED AS EQUAL (silent false-positive — browsers use Uint8Array, not Node Buffer, so the path is common); `isBuffer` is now `ArrayBuffer.isView`, which takes the real byte-comparison branch (different views → false, identical → true)
- feat(browser): parallel browser pages + per-session event routing — files run concurrently through a bounded pool (default 8; each page is a renderer process) with results/suites in INPUT order (the pool writes by index), so the merged report stays deterministic; the CDP driver routes console/exception/log events by flattened-session id (pageListeners map) instead of one shared eventBus that `newPage` overwrote — pages no longer clobber each other's events, and listeners unregister on page close
- feat(browser): importer-relative resolution + dynamic `import()` graph walk — `resolveSpecifier` uses `import.meta.resolve(spec, parent)` with the IMPORTING file as parent, so bare specifiers walk node_modules from the importer and `#` aliases resolve against the importer's package imports field (the zero-arg form resolved against @magic/test's own package.json — a consumer's own `#imports` aliases misresolved); `getImportSpecifiers` is a generic recursive AST walk collecting every module-source node (ImportDeclaration, ExportNamed/AllDeclaration, ImportExpression) with a string-literal source at any nesting depth, so dynamic `import()` specifiers land in the import map (template-literal and non-literal sources are skipped — not statically resolvable)
- feat(browser): V8 coverage from Chromium through the existing pipeline — the CDP driver starts `Profiler.startPreciseCoverage` BEFORE `Page.navigate` (about:blank target first — scripts compiled before the profiler starts are not covered), TS is transpiled with an INLINE source map (no extra `.map` request, real stack traces), every served file is recorded (requested path → resolved file + map + lineLengths), and page scripts are converted to the node NODE_V8_COVERAGE process-coverage format (served urls → `file://<resolved>`, TS files contribute source-map-cache entries) — the existing loadCoverage/convertScript/merge pipeline consumes it unchanged; the stale-build heuristic excludes V8's call-site-inferred listener names (anonymous listeners registered the same way share an inferred name — not stale-build twins)
- feat(browser): runner wiring — `browser: true` tests run in real Chromium. `run()` partitions each collected file (`partition.ts`): entries without a single browser leaf go through the exact previous path with the ORIGINAL collection (containment by construction — a suite with no `browser: true` anywhere behaves bit-identically), browser leaves never reach `runSuite`, so they cannot be worker-dispatched. The new `runBrowserFiles` resolves the browser once, launches ONE headless Chromium (lazily), and per file: builds the import graph (test file + runtime + filter), serves it on an ephemeral loopback file server (on-the-fly TS transpile), opens a page, polls `__MAGIC_TEST_DONE__`, reads the JSON results and converts them to node-shaped `TestResult`s + a `Suite` that merge, print and count exactly like node results — it never throws, harness-level problems come back as `outcome.error`/`outcome.skipped` and fold into the exit code (a synthetic failure per file when the browser is missing and the policy is fail). Full browser runtime: nested suites, `beforeAll`/`afterAll`/`beforeEach`/`afterEach`, per-test `before`(cleanup)/`after`, `runs`, per-test timeout, shared `evaluateTestResult`/`getTestKey`/`cleanFunctionString` so comparison and key/msg semantics CANNOT diverge between the two paths; hook errors are logged and do not flip pass/fail (mirroring node); `component` → explicit error (Svelte component tests are node-only), `__isolate` → warn once + run (isolation is a node-worker concern). The CDP driver survives the happy-dom global shims (node:http instead of fetch; pristine WebSocket/Event/queueMicrotask swapped in for its lifetime, restored on close). CLI: `--browser <path>`, `--browser-missing fail|skip` (env: `MAGIC_TEST_BROWSER`, `MAGIC_TEST_BROWSER_MISSING`, `MAGIC_TEST_BROWSER_TIMEOUT`)
- feat(browser): per-test browser execution via real Chromium over CDP — an opt-in `browser: true` field on `Test` AND suite objects (a node's own value wins, else it inherits the nearest ancestor suite's value, default `false`); browser resolution is CDP-only with one rule on every OS (Chromium → Chrome → Edge, each candidate discovered via PATH/common locations/Windows registry and VALIDATED with `--version` before use — no Safari/WebDriver path: we test general JS in a real browser, not engine quirks); when no browser is found the default fails loudly, `MAGIC_TEST_BROWSER_MISSING=skip` skips (node results still stand); opt-in auto-download of a cached Chromium via @puppeteer/browsers (`--browser-download` / `MAGIC_TEST_BROWSER_DOWNLOAD=1`, cache dir `MAGIC_TEST_BROWSER_CACHE`, default `~/.cache/magic-test-browsers`) — the dependency is optional and lazily imported, a missing install produces a clear actionable error
- feat(dom): render/audio/loop fakes ported from consumer test suites (arm/engine `test/.mocks/fakeGL.ts`) — `initImageBitmap()` stubs the global `ImageBitmap` class three/webgpu's `TextureNode._getFlipYUniform` touches unguarded (WebGPURenderer-on-WebGL-backend tests); opt-in because stubbing a global constructor changes `instanceof` semantics. `initFakeXR()` stubs `XRWebGLLayer` for three.js WebXR paths. `initFakeAudio({ timeDomainFill?, frequencyFill? })` installs a fake `AudioContext` (+ `webkitAudioContext`) with the full node-construction surface (gain/analyser/buffer-source/compressor/panner/media sources, `decodeAudioData`, suspend/resume/close); analyser fills default to 128 and a second call retunes them without reinstalling (level is semantically meaningful — consumers inject different fills for loud vs idle). `freezeRaf()`/`unfreezeRaf()` no-op/restore `requestAnimationFrame` on globalThis AND window (three.js captures `self` as its rAF context) — happy-dom's `setImmediate`-based rAF keeps render loops firing between/after tests otherwise; the pair matters because a permanent freeze deadlocks sibling suites that await a frame. All opt-in, never auto-installed
- fix(analysis): `__isolate` counts for suite-level isolation analysis — `testNeedsIsolation` (per-test) honored it, but `analyzeTestHooks` only looked at before/after/beforeEach/afterEach, so an array suite whose only isolation signal was `__isolate` never reached `runIsolatedArray` and ran main-thread with snapshot/restore — racing sibling suites on shared globals (found by the freezeRaf test breaking requestAnimationFrame.ts in shared runs; the ddl tests' "routed to an isolated worker batch" comment described behavior that never happened). Suites with hooks or global-touching fns are unaffected; ddl-style env-only suites keep their main-thread path (modifiesGlobals stays false)

#### 0.3.73

- fix(svelte): type-only imports are erased instead of rewritten as value imports — the import extractors treated every `ImportDeclaration` as a value import, so `import type { Path } from '$app/types'` was rewritten into a runtime `import { Path }` from the `$app/types` shim (which only provides type names), and every test file transitively importing such a module died at ESM linking with "does not provide an export named 'Path'" (hit downstream in @systemkollektiv/pocketbase, where the auth utils import SvelteKit's `Path` type); declaration-level `importKind: 'type'` (`import type { X }`, `import type Def`, `import type * as NS`) and per-specifier type marks (`import { type A, B }`) are now dropped in all four extractors (`extractImports`, `extractImportsSync`, `extractImportedNamesFromCode`, `extractPureNamedImportsFromCode`), covering both the async and the sync loader path; an import whose specifiers are ALL type-marked is skipped entirely and deliberately NOT treated as a side-effect import (`import 'pkg'` still runs); pinned by 7 tests (5 × `extractImportsSync` shapes, 2 × `processImports` end-to-end against the `$app` shims)

#### 0.3.72

- test: coverage round 3 — 89.45% → 89.67%: `expectedArguments` destructuring + paren-less arrow shapes (pinned via `eval` — the TS loader re-emits parens, so the no-paren branch is unreachable from hand-written source; also pins the first-`)`-cut truncation of default-arrow params), the JS-barrel re-export chains (batch/named/namespace `.js` re-exports, the svelte-only package IMPORT, the degraded throwing placeholder for a broken `.svelte`, `processJsReexport` visited-set reuse), persistent-cache `dropManifestEntries`/`getCacheDir` (the cache-cap eviction path), the one-call `initMaplibre` setup (WebGL2 + Worker shim — a SINGLE test: it mutates `globalThis.Worker`, and `initWorkerShim` is a no-op while a Worker global exists), and `resolveAlias`'s extension-less sibling fallback (a `.js` import resolving to the bare file). Skipped as unreachable: the `pathUtils` dead `ext===''` check inside an `ext!==''` guard, `compiler-cache`'s cache-hit-only branches, the `acquireLock` waiter branch (OPEN_ISSUES), `maybeInjectMagic`'s config block (needs a real magic app boot)
- fix(error): `toImportError` propagates the original error's code again — the propagation branch was gated on `is.ownProp`, which gates on `isObjectNative`, false for EVERY Error instance, so no real input ever carried its code into the wrapper. Found by the new coverage tests; pinned by them
- test: coverage round 2 — 88.91% → 89.45%: the phase timeline (`printPhases` table), import-error wrapping, `acquireLock` semantics, the `$app` paths/navigation/env shims (env via a child-process fixture config — the shim reads vite.config at module-eval time), mount error wrapping (`[svelte]` link wrap, plain passthrough, symbol-props rejection — as a SEQUENTIAL suite: plain-array suites run tests concurrently, and concurrent mounts race the shared svelte mutex), import-map package resolution (exact/wildcard/parent-key/directory targets), the .d.ts type-check worker's message handler, and the SvelteKit request-store mock rewritten as a child-process test (the in-process fake was order-dependent: runTestCore caches `loadKit` per process, so a suite-level fake only won the race by luck)
- fix(loader): the sync loader's `$app` shim resolution is alive again — `appShims.ts` moved into the `tsLoader/` subdirectory in the module split (one level deeper), but its shimsDir math still went up two levels, so `resolveAppImportSync` pointed at a nonexistent directory and returned null for EVERY `$app/*` import on the registerHooks path (dead since the split, b67afb23). Found by the new coverage tests — the sync path had no `$app` coverage; pinned by 10 tests (shim resolution + `$app/env` private/public synthesis)
- test: coverage round — nine new test files raise statement coverage 86.97% → 89.05% warm / 89.10% cold (acceptance bar 88.79%): the sync loader internals (appShims, queries, syncFs/syncTranspile/syncAliases), transpileCache (incl. the disk-hit path via fixed-key probes), the fake WebGL2 context, the SvelteKit request-store mock (fake-kit ready path), compileSvelteJs, the resolve-phase path normalization, the svelte-only import strategies (incl. the lazy-barrel gate), the `$app/state` shims, and the JS-barrel re-export walker; also pins the one-shot component unmount (P0.3)
- feat(runner): worker-execution ruler — `MAGIC_TEST_WORKER_TRACE=1` counts and times every isolation-worker round-trip (spawn → settle) in the runner, and the worker reports its own phase breakdown (spawn→boot, bootstrap, setup, beforeAll, prewarm, run, cleanup, residual) via a FIFO message correlated by worker identity — isolation workers `.terminate()` after every round-trip, so `--cpu-prof` never flushes them and the execution phase was invisible; first measurements: run p50=8ms, the phase is contention-dominated (fixed spawn+bootstrap overhead ~290ms), not structural
- refactor(svelte): `resolveAndCompileImport` split into one strategy per phase — the 660-line module becomes entry (dedup + orchestration), resolve (import-map, `$app` shims, svelte client, scoped/bare packages, vite aliases, relative paths, per-specifier memo) and compile (CSS/asset classification, on-demand barrel, barrel compile, full compile with persistent record) + a shared svelteOnly module; consumer import paths unchanged; two bugs caught by the suite during the move and fixed (shimsDir relative depth, isolation test hygiene)
- feat(runner): timeout diagnostics for tests that time out with a FileReader/Image promise chain still pending — the failure path now reports pending native image decodes (cross-copy `Symbol.for` registry: count + oldest elapsed) and DOM timer health (a 0ms timer on the shared happy-dom window raced against a real-time budget — happy-dom's `FileReader` runs on `window.setTimeout`, so "starved" discriminates scheduling starvation from native-decode contention); wired into `runTestCore`'s catch (main and worker paths), best-effort: never throws, never changes the failure, silent when there is no DOM and nothing pending
- fix(dom): `checked()` fires `input` before `change`, like a browser — checkbox/radio activation dispatches `input` THEN `change`; the shim dispatched only `change`, so `bind:checked` (which listens for `change`) kept working but anything listening for `input` missed the event; the test asserts the dispatch order
- docs: `$app/paths` `match()` is a test shim, not the router — it has no route manifest, matches three built-in patterns and returns null otherwise; `resolve()`/`asset()` honor `base`/`assets` scraped from the vite config kit block
- fix(runner): the native runner runs every matching hook file — beforeAll/afterAll dispatch used `.find()` on the basename, so two hook files sharing a basename across directories silently dropped all but the first; now `.filter()`. The header comment documents the runner's role and its verified known divergences from the unit runner (shared `evaluateTestResult` keeps pass/fail decisions in sync; no sharding/throttling; `NODE_V8_COVERAGE` re-exec coverage)
- refactor(svelte): `compileSvelteJs` uses the shared compiler cache — it was the last module with its own `svelte/compiler` import cache; it now goes through `compiler-cache.ts` (one cache, pre-imported on the main thread, lazy in workers)
- fix(analysis): `testWalker` sees siblings of a `tests`/`nested` key — the walker skipped ALL sibling keys of an object-style suite whenever `tests` or `nested` was present, but the runner treats every key except beforeAll/afterAll/fn/tests as a suite, so isolation analysis never saw mixed object-style suites (their hooks never scanned → isolation decisions missed); the walker now treats the same keys the runner does
- fix(svelte): brace-balanced kit-block scraping for the `$app` shims — `$app/env` and `$app/paths` scraped vite.config with a non-greedy `kit:\s*\{([\s\S]*?)\}` regex that stopped at the FIRST inner `}`, silently dropping every key after any nested object (`kit: { files: { routes: … } }`, adapter calls with braces); the new shared `shims/$app/kitConfig.ts` does a brace-balanced, string-aware scan and both shims consume it
- docs: stale-facts pass over README and docsrc — the `compileSvelte` bullet shows the current async signature, `npm test` is no longer labelled the fast mode (fast is `npm run test:ci` / `t -p`; `npm test` runs coverage), changelog typo fixed (0.3.41 referenced 0.0.40, meant 0.3.40)
- fix(svelte): degraded barrel compiles throw the cause, not a baffling TypeError — a timed-out svelte-only barrel compile emitted `export const X = {}`, so the test failed with "X is not a function" far from the real cause, and a NON-timeout compile error was stubbed with no warning at all; the placeholder is now callable and throws the cause when used (property access behaves like the old `{}`), every failed compile is warned, and timeouts still mark the transform degraded so the stub is never cached
- fix(perf): the prewarm warm-cache probe sampled the wrong bucket — `graphLooksWarm()` probed the first five manifest entries under node_modules (in practice test-fixture packages: always-miss stale paths, or swept to empty), so it could NEVER return true and every warm run paid a full prewarm pass (phase delta +640ms); the probe now samples the RESOLVED COMPONENT SOURCES themselves — warm prewarm +640ms → +7ms, cold path unchanged
- perf: transpile memory cap 512 → 2048 MiB — headroom, not speed: a full run transpiles ~250 files per process, so the cap was never reached; bumped in both mirrored layers (async `transpileCache` and sync `syncTranspile`)
- fix(perf): the bench harness reports the real run, not a nested child — `bench-run.mjs` parsed the FIRST "Ran N tests" line, and nested child runners (workerE2e et al.) print their own summaries, masking the parent's numbers (reported tests=10); it now takes the LAST match. `persistentCache.test.ts` compares against the `CACHE_DIR` constant instead of hardcoding the default dir (any run with `MAGIC_TEST_CACHE_DIR` set used to fail it)
- feat(perf): instrumentation harness + `MAGIC_TEST_PHASES=1` — the env var prints a phase-timestamp table to stderr after a run (runner: loader-imports → dom-build → prepare → collection → prewarm → execution → teardown; CLI: spawn → child-exit → coverage), attributing the wall−reported gap without external tooling (named PHASES, not PERF.md's proposed TIMING — `MAGIC_TEST_TIMING` is already the `-s` slow-report flag). New `scripts/perf/`: `bench-run.mjs` (whole-suite benchmark: load gate `load1 < cores/4` marks runs contaminated, cold|warm cache modes via a bench-private cache dir, JSONL history + `compare` median mode, process-tree kill on timeout, dist-freshness warning), `exit-guard.mjs` (asserts a child exits NATURALLY within budget; an unref'd backstop in the child dumps `getActiveResourcesInfo()` and exits 99 on hang — pins the manifest-worker leak fix; hard-kill watchdog above the budget), `profile.mjs` (CPU-profile aggregation: per-thread self-time, area rollup, caller attribution, wall vs busy vs avg-parallelism; profile-file count = threads-per-run), and nine micro-benchmarks under `micro/` (compile hit/miss, transpile, analyze-suite, manifest ops, coverage pipeline, worker round-trip single-vs-batch, discovery, alias-resolve stat-storm, snapshot cost) with `micro/run-all.mjs`. npm scripts: `bench`, `bench:compare`, `exit-guard`, `profile`, `micro`
- refactor: every filesystem operation now goes through `@magic/fs` — the last raw `node:fs`/`node:fs/promises` VALUE imports in src/, test/ and scripts/ are gone (type-only `Stats`/`Dirent` annotations stay; types are not operations). Found while building the harness: Node 26.15.1's callbackless `fs.rm` on the default export returns `undefined` and then throws `TypeError: callback is not a function` inside rimraf — `@magic/fs` spreads `fso.promises` over the default export, so its promise-methods are the pure `node:fs/promises` forms and dodge that crash class. Measured cost of moving the sync loader layer onto `@magic/fs`: loader-import floor 218ms → ~221ms warm (+~1.4%; a first-run spike to ~240ms until NODE_COMPILE_CACHE absorbs the new dependency graph), full-suite wall unchanged. Suite 3524/3524
- fix(stats): `-s`/`--slow`/`--timing` actually prints the slowest-tests report now — the report lived only inside `info()`, which the runner never calls (it prints per-suite via `printSuite`), so the flag was a no-op in every run. `printSlowTests()` is a named export called from `run()` after the summary; failures are included (a 30s timeout IS the slowest test — `runTestCore` already stamps duration on every result, pass or fail). Regression guards: `test/exitGuard.ts` (compile child + full runner child must exit naturally, pinning the manifest-worker unref design) and a failing-slow-test case in the info report suite
- refactor: the five largest modules are split into focused submodules with unchanged import paths — `tsLoader.ts` (1445→100 + 7), `resolveSvelteOnlyExports.ts` (933→156 + 4), `astParse.ts` (760→barrel + 3), `convert.ts` (859→251 + 3), `v8read.ts` (562→107 + 2); dead exports removed (`fileIdentity`, `removeIfExists`, `resetWalkCacheForTests`, `printCacheReport`)
- feat(cli): `--failed-only` is now silent except for failures: beyond the pass lines/coverage table it already suppressed, the run-phase noise is gated too (the `### Testing package` banner, the magic-app `prepare` line, the system describe, the collection progress and the `Found N tests` annotation, and the expected-fixture `E_EMPTY_SUITE` log), and the tests' OWN console/stdout output is captured (new `src/lib/outputCapture.ts`: console + `process.stdout/stderr.write` patched, attribution per async scope via AsyncLocalStorage) - a failing test's logs are printed above its FAIL line (workers hand their batch's buffer back over the result message, the parent prints it only for failing batches), a passing test's logs are dropped. The final `Ran N tests` summary always prints; `-l`/`--verbose` restores the full output
- fix(svelte): DDL trace lines append to `node_modules/.magic-test-ddl.log` (override: `MAGIC_TEST_DDL_FILE`) instead of stdout via `_rawDebug` — parallel svelte compiles run while DDL-enabled tests hold the env var, and the `[DDL]` lines interleaved with test results, making the output unreadable for humans and LLMs alike. File appends still bypass the log stack, so a logging deadlock cannot hide the trace that would explain it; hold/release tracking (`globalThis.__DDL`) is unchanged
- feat(cli): `--failed-only` / `--failures-only` / `--failed` / `--fail` (env `MAGIC_TEST_FAILED_ONLY=1`, forwarded to the unit child) prints only failing suites and their fail blocks — no per-suite pass lines, no coverage table (unless `-l`/`--cache`). Pass `--error-length 0` alongside for untruncated error strings. The `Ran N tests` line, collection warnings and exit codes are untouched. Built for feeding test output to an LLM that fixes the failures
- fix(loader): the `stripTypeScriptTypes` ExperimentalWarning no longer pollutes test output. Node emits it on the first call of `node:module`'s `stripTypeScriptTypes()` (used by the strip-mode loader), and `--disable-warning` filters by warning TYPE, which would hide EVERY experimental-feature warning. The loader registration module now drops just this one message and re-emits everything else through Node's default `'warning'` listeners, so all other warnings keep their native formatting — and every thread that loads TS modules imports that module to register the hooks, so main process, workers and the bridge are covered at one choke point
- fix(test): env-mutating tests restore the previous value instead of blind-deleting — running the suite with `--failed-only` puts `MAGIC_TEST_FAILED_ONLY=1` in the test process, and a test deleting it un-gated every later print of the run (same latent hazard for `MAGIC_TEST_VERBOSE`/`MAGIC_TEST_TIMING` under `-l`/`-s`)
- feat(coverage): the loader strips TypeScript with node:module's `stripTypeScriptTypes` (mode `strip`) instead of the TypeScript transpiler — the transpiler collapses lines (drops `import type` blocks and other type-only syntax), so a source map built on its output (svelte's `compileModule` map) remapped V8 coverage onto wrong original lines (the "coverage points at comment lines" offset). Strip mode replaces types with whitespace at the SAME positions, so the map lands on true original coordinates; `compileModule` output is served with an inline base64 data-URI source map (no sidecar can sit next to in-memory code served under the original file URL) and `--enable-source-maps` records it in the `NODE_V8_COVERAGE` dump. Syntax node cannot strip (enums, namespaces, …) falls back to the transpiler — those files keep the old shifted behaviour instead of failing the load
- fix: function-string cleaning and the isolation analysis tolerate strip-mode type padding — Node's `stripTypeScriptTypes` (mode `strip`) replaces type annotations with whitespace, so hook sources arrive as `(x        , y        ) => x + y` and `(globalThis    ).apiPort`; `cleanFunctionString`/`stringify` normalize arrow parameter lists, and the `globalThis` port/file regexes tolerate the stripped cast's parens and whitespace. Behavior is unchanged for transpiler output
- feat(coverage): the .d.ts type-check verdicts count as coverage. Declaration files are never executed, so V8 coverage can never report anything for them — and since 204d331a they were excluded from the report entirely, leaving types-only packages (e.g. @systemkollektiv/types) with an empty coverage table. The runners (unit.js and the native runner) now persist the per-file verdicts of the virtual d.ts suites to the coverage temp dir (`MAGIC_TEST_DTS_COVERAGE_FILE`), and the report merges them back in: a file whose suite passes (file compiles + every declared symbol checks) is reported as 100%, a failing one as 0% with its lines listed as uncovered. `--include`/`--exclude` still apply (minus the internal d.ts exclusion), `MAGIC_TEST_SKIP_DTS_TESTS=1` and `--filter` runs simply report no d.ts entries

#### 0.3.71

- test(dom): the MessageChannel globals suite works with ports that lack `unref()` — the DOM environment exposes happy-dom's `MessagePort` polyfill, which has no Node `unref()` (and the DOM lib type used in tests doesn't declare it either), while the suite called `port.unref()` directly; unref now runs through an optional call, so the suite's event-loop-free-exit guarantee holds for Node's ports and the polyfill's alike

#### 0.3.70

- fix typescript code generators for 7
- update dependencies (typescript 7!)

#### 0.3.69

- fix(compile): svelte-only package imports are kept, never stubbed. `processImports` replaced them with `const X = {}` — a workaround from before the loader could resolve svelte-only packages — so the compiled component held an empty object and every test rendering the imported component died inside the update flush (symptom: a component importing `svelte-easy-crop` entered edit mode with no crop UI and no Save/Cancel buttons, while every other interaction passed). The bare import now stays in the compiled output; the runtime loader resolves svelte-only packages through `compileSvelteFile` (the P1 mechanism). Cached stubbed artifacts cannot survive the upgrade: the manifest's pipeline stamp covers the changed compile stage
- fix(bin): a package `svelte`-condition target that is plain JS/TS is loaded natively instead of compiled as a Svelte component. Packages pointing the `svelte` condition at a JS barrel (the svelte-easy-crop shape: `svelte` → `index.js` → imports `.svelte`) were fed to the Svelte compiler, which treated the barrel's source code as template text — the component rendered `import Widget from './Widget.svelte'` as visible text. Only raw `.svelte` targets need precompiling (the load hook has no `.svelte` handler); JS/TS entries are now returned as file URLs and their inner `.svelte`/`.svelte.js` imports go through the existing resolve+load hooks. Applies to both the scoped and unscoped svelte-only blocks
- test(svelte): regression coverage for svelte-only package imports — unscoped, scoped, and JS-barrel (svelte-easy-crop) shapes mount and render the dependency through a consumer component, plus a compile-level assertion pinning that the bare import survives and is never stubbed

#### 0.3.68

- feat(svelte): `component:` fields and `mount()` accept bare package specifiers. `component: 'svelte-easy-crop'` (or `'@scope/ui/Button'`) previously died with "Svelte component not found" — only paths and `#`-import-map specifiers resolved. Bare specifiers now resolve through the package's svelte export condition via the collector's own resolver (`resolveComponentSpecifier` → `resolvePackageExport`), so packaged components — including svelte-only packages and subpath exports — mount exactly like source components, and the prewarm warms their compile graph too. Path-shaped specifiers keep their path semantics (a missing `src/...` still errors on the path it named)
- fix(cache): the compile-cache manifest lock no longer loses updates under load. The age-based steal (lock older than 10s = pathological stall) could fire against a LIVE holder whose RMW continuation was merely starved of event-loop time; the stealer commits, the stalled holder resumes and writes its stale read over the stealer's commit — a just-recorded entry missing on the very next lookup (reproduced: five steals at age >10s against live same-process holders, phantom cache misses in the manifest tests). Four layers now: holders heartbeat the lock while their RMW runs (so age only grows for genuinely wedged processes); the RMW re-reads and re-applies if the manifest changed underneath it (optimistic concurrency); a write fence verifies lock ownership immediately before writing and REDOES the mutation under a fresh lock instead of clobbering (dropping it only after two steals inside millisecond windows — a lost record is a cache miss that self-heals, a clobber is data loss); and lock release retries instead of orphaning the record on a transient failure (an orphaned record is exactly what the age-steal recovers from)
- fix(dts): the .d.ts check worker's bootstrap survives transient loader failures. The eval-worker bootstrap (`register(loader)` + `import(entry)`) was fire-and-forget — any hiccup (fd/IO contention under load, the register/import handoff racing) became an unhandled rejection, killed the thread with exit code 1, and took EVERY pending type-check down with it ("dts type-check worker exited with code 1" under full-suite load). The bootstrap now awaits the registration, retries the whole sequence once after a short pause, and only then exits non-zero — which the parent turns into a descriptive rejection
- feat(dom): the DOM environment is built eagerly by default — at runner/worker start, before the first test module is imported. `File`/`Blob`/`FormData`/`URL` are Node-owned keys that cannot carry lazy getters (arming them trips Node's lazy-builtin machinery), so under the lazy default a `new File(...)` constructed before the first DOM access produced a File from a different realm than happy-dom's `FileReader` expects — a deterministic "parameter 1 is not of type 'Blob'" failure in single-file runs and partial brands mid-function under mixed access. `MAGIC_TEST_LAZY_DOM=1` restores the deferred build (plain non-DOM suites then pay no DOM cost); `MAGIC_TEST_EAGER_DOM=1` is accepted as a no-op. Prewarm workers stay lazy by construction (they run no test code, and the lazy getters still build on demand if a component touches the DOM at module level)
- fix(dom): the Image polyfill notifies `addEventListener` listeners and fires `error` on decode failure. It stubbed `addEventListener`/`dispatchEvent` to no-ops on the SHARED `HTMLImageElement.prototype` — every `<img>` in the DOM lost event handling, and the polyfill's own load notification only ever reached the `onload` property handler, so every `img.addEventListener('load', …)` flow in component code was untestable without a test-side factory workaround. Decode failures dispatched `load` instead of `error`. The overrides now live on a per-window intermediate prototype (hung off `window.Image.prototype`, which carries happy-dom's per-window `PropertySymbol.window` binding — skipping it breaks every `setAttribute` on the instance), `addEventListener`/`removeEventListener` track per-instance listeners that fire alongside the `onload`/`onerror` handlers, the native dispatch happy-dom raises inside the `src` setter is suppressed (the decode promise fires the single notification, after width/height/`_nodeCanvasImage` are in place), and `window.Image === globalThis.Image` — the identity split gave `new window.Image()` and bare `new Image()` different event behavior in the same process
- feat(loader): unscoped packages that export ONLY the svelte condition (the whole unscoped Svelte-library ecosystem — `svelte-easy-crop` and friends, `exports: { '.': { types, svelte } }`) resolve through the svelte compile path instead of dying with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Node does not know the `svelte` condition, and a global `--conditions=svelte` breaks svelte itself (it fights the single-client-instance resolution); the loader now mirrors its scoped-package handling for unscoped bare specifiers, gated on the absence of every server-safe condition (import/browser/default/node/require) so server-safe packages keep normal resolution. The per-package answer is cached for the run
- fix(coverage): compiled `.svelte` components report real source lines. The compiler's source map describes the generated code, but `processImports` (import rewriting) and `transformForNode` (`_unknown_` renames) shift every offset after them before the file is written — coverage remapped through the stale map landed past the end of the source file (the "DateInput.svelte: 64 source lines, reported 84-98" symptom), making gap targeting guesswork. Both rewrites now report their edits and `adjustSourceMap` translates every mapping's generated position through them (segments swallowed by a rewrite are dropped; newline-removing edits move segments to the new line). When a script's executed content provably differs from the file on disk and no map bridges them, the report marks the uncovered-line list with a `?` instead of presenting generated-code coordinates as source lines
- fix(prewarm): the prewarm worker registers the Svelte/TS loader itself — `module.register` is per-thread, so the main process's registration never reached it, every `.svelte` prewarm import died with `Unknown file extension ".svelte"` under `MAGIC_TEST_VERBOSE_ERRORS`, and the prewarm silently warmed nothing
- fix(isolation): snapshots no longer corrupt function-bearing globals. `deepClone` drops functions (they cannot cross the postMessage boundary), so a global whose graph contains methods — the shared fake-WebGPU world, any mock object — was restored into isolated workers as a method-less shell ("d.createBuffer is not a function" for every later user). Such globals are now stored as a marker (the property counts as seen, so restore never deletes the worker's live value) and never installed; the fake-WebGPU slot joins the explicit skip list alongside the shared window and the timer state
- update dependencies

#### 0.3.67

- fix(cache): the persistent compile cache can no longer serve an artifact for a source version it was not compiled from. Entries recorded the file's stat at RECORD time, so any write landing during the compile window (an editor save, a `cp`, a `git stash`/`pop`, a formatter — 25–800 ms measured on a real project, most of it `processImports`) left the manifest describing the NEW file next to the OLD file's output: such an entry validates perfectly forever and serves stale output on every later run. `compileSvelte` now returns the `SourceVersion` it compiled (stat taken before the read, sha256 of exactly those bytes) and `recordCompile` requires it; the in-memory caches record the version before the work and carry size alongside mtime. Two related holes closed on the read path: `getCachedCompile` no longer skips the hash when mtime+size match — an mtime-preserving rewrite (`cp -p`, `rsync -a`, `touch -r`, a backup restore) reproduces both and used to hit forever — and validation is content-based all the way down: every check recomputes the source's sha256 instead of trusting a memo keyed on the file's identity (`dev:ino:ctime:mtime:size`) — coarse-tick filesystems (ext4 updates ctime on a ~4 ms tick) reproduce an identical identity across an mtime- and size-preserving rewrite within one tick, and a stale memo then serves the previous version's artifact forever; the read is the cost of soundness
- fix(cache): the manifest is invalidated when the compile pipeline itself changes. The artifact is a function of the source AND of everything between the source and the artifact (preprocessors, import rewriting, transforms) — a pipeline change left every source hash matching, so stale output was served forever with nothing to invalidate it. The manifest now records a content hash of the pipeline's own code (the svelte compile stage and the loader stage); content, not mtime, so an install that re-extracts every file with a fresh mtime does not wipe the cache CI persists between jobs; computed lazily and memoized per process. An unresolvable value (`unknown` — running from source, or a transient read failure) never invalidates, on either side, so a process that merely could not look cannot destroy a cache shared with every other worker
- fix(svelte): the source map is part of the compiled island. A missing `.map` sidecar (partial wipe, failed write) left the component hitting the cache with every import intact and every test green — while V8 coverage, which remaps through it, silently read 0% for exactly that state, persisting until the cache was wiped. The island check now requires the sidecar when the artifact references one, turning that into the existing recompile-and-heal path (the css sidecar stays optional by design)
- feat(cache): the cache dir has a ceiling and can be inspected. It had no bound at all — the sweep dropped manifest ENTRIES whose source was gone but never the files behind them, so a CI job caching `MAGIC_TEST_CACHE_DIR` between runs only ever grew (25 MB for a project with 436 compiled components). `MAGIC_TEST_CACHE_MAX_MB` (default 512, `0` disables) caps the whole dir: after the run, the oldest derived files are evicted down to half of it — never anything newer than the run (a compiled artifact is an import target; deleting one mid-run is an ERR_MODULE_NOT_FOUND, not a cache miss), never the protected manifest/lock/discovery files — and their manifest entries are dropped alongside. New `t --cache` prints what is in the cache after the run: per-bucket size, entry count, the svelte/pipeline stamps and whether they are current, orphaned artifacts, and the cap state
- fix(collection): the stall watchdog is armed, not polled. It used to be a `setInterval` (stallTimeoutMs/4, floor 250 ms) that woke the loop even while the batch was healthy and added up to a quarter of the timeout — 5 s at the default — on top of every abort, so a correct, fully labelled abort could be observed seconds late and fail its own wall-clock bound on a busy box. A `setTimeout` armed on the last progress and re-armed by every completion makes the bound the bound, and a healthy batch costs no wake-ups (test: the abort bound now measures the thread's actual timer lag instead of reading `os.loadavg()`, which reports an idle box during a full run)
- test(ddl): the DDL capture tests capture for real now — `ddl` writes through `process._rawDebug`, not `console.log`, so the stub recorded nothing and the deep-equal check forgave the empty side; the release-order test snapshots the map's array instead of holding a live reference to one a later `ddlRelease` splices
- fix(runner): a function-valued suite warns instead of silently running 0 tests. A function where tests are expected — an unawaited `export default gen()`, a lazy factory value — reaches the suite runner as neither array nor object: it runs nothing and reports a silent 0-test suite. Neither runner expands functions; dynamic test generation belongs at the top level of the module (`const tests = await gen(); export default tests`), which runs at import in every runner and turns a generation failure into a named collection error. Both runners now warn, naming the suite and showing the call
- fix(dts): the .d.ts type check runs on a worker thread. The TypeScript program build is a synchronous multi-second block (lib chain plus every in-program `@types` package) that starved the caller's event loop — stall watchdogs fired seconds late, and any test whose wall-clock deadline landed inside the block failed on timing alone. One unref'd worker per process now runs the checks, torn down after 5 s of idleness (the message channel keeps the parent loop referenced even unref'd) so the compiler stays loaded across a phase; the public API was already async and is unchanged
- feat(svelte): binary asset imports bind to url strings. `import favicon from './x.svg'` hit Node's ESM loader and died with ERR_UNKNOWN_FILE_EXTENSION; bundler semantics say the module form of an asset is a url string — default/named imports become `const favicon = 'file:///…svg'` (namespace imports get the `{ default: url }` form), side-effect asset imports are dropped like CSS. `.wasm` and `.json` stay out deliberately: wasm needs instantiation, json a parsed object — failing loudly beats a silently wrong binding
- fix(canvas): element `toDataURL`/`toBlob` rasterize via node-canvas. happy-dom's canvas cannot rasterize — `toBlob` handed back an empty Blob, `toDataURL` was equally useless, and downstream tests resorted to poking `_nodeCanvas` test-side. Both element-level methods now delegate to the node-canvas backing the getContext patch, created lazily on first use (a canvas that never had a context still rasterizes); `toBlob` delivers the window's Blob so `instanceof` holds in tests either way
- fix(stats): the suite report shows nested test results. Object-style suites store nested results under dotted keys (`/file.ts.suiteName`), and printSuite filtered every key that was not the suite name itself, so failing nested tests printed a count but never the line; the suite's own nested keys now get through, foreign suites stay filtered
- fix(svelte): a stale barrel-cache entry is dropped before recompiling. When the cached wrapper read failed (deleted file), the recompile ran but the stale `barrelCache` entry stayed — and `getSvelteExports` serves `barrelCache.exports` when present, so the fresh compile's export list was ignored in favour of the deleted wrapper's (possibly empty)
- fix(svelte): the DDL watchdog stays silent. The `[DDL-hb]` heartbeat and `[DDL-waiting]` dump wrote to stderr on every 1 s tick while `MAGIC_TEST_DDL` was set — polluting the very stderr captures the DDL tests assert on. Hold/release tracking stays for diagnostics; the interval now only keeps the process informed that DDL bookkeeping is live
- feat(native): the node test runner reaches parity with the unit runner. It used to run a different suite: nested suite objects became junk cases, single-test objects and FN filtering were ignored, `runs:` and `timeout:` did nothing, component tests ran outside the mounted `$app` context, and a leaked timer could fire into a later test. Nested suites now register as nested `describe()` blocks with their own hook wiring; single-test objects run only when the FN env names their key (never recursed into — that would invoke fn/before hooks at conversion time with no cleanup); unawaited promise exports are unwrapped; `runs:` executes every run (all must pass, the last failure is reported); component fns run inside the mounted component's `$app` context; every test runs in a timer-scope sweep; the virtual .d.ts type-check suites join the collection (`MAGIC_TEST_SKIP_DTS_TESTS=1` disables)
- fix(unit): the collected test count matches what the runner actually runs. The annotation counted array lengths and every object value: nested suite objects counted as one junk test, function suite values counted as their (unrunnable) self, and single-test objects counted even when the FN filter excluded them. The count now mirrors `runSuite`/`runTestObject` — nested suites recurse, function suites count 0, single-test objects count only when the FN env names their key — and never invokes a test fn
- deps: updates (svelte 5.61.1, oxc-parser 0.163.0, @magic/* bumps; the glob/minimatch overrides are gone)

#### 0.3.66

- fix(build): the formatter no longer runs over `dist/`
- feat(system): container-aware resource detection (`lib/system`) — reads cgroup v2 (`cpu.max`, `cpuset.cpus.effective`, `memory.max`, `memory.stat`) and v1 (`cpu.cfs_quota_us`, `memory.limit_in_bytes`), plus the affinity mask, and reduces them to the binding constraint. Node reports HOST resources inside a container (`os.availableParallelism()` ignores the `--cpus` quota, `os.loadavg()` is not namespaced), which sized every auto-tuned knob for a machine that does not exist. New env banner with `--verbose`/`--timing`/`MAGIC_TEST_ENV_INFO=1`: `env: cgroup: v2 · cpus 1.00 → 1, quota 1, affinity 16 · mem 2.0 GiB · pressure: ok · budgets: …, workers 1, heap 768MiB`
- fix(collection): test files are no longer dropped silently. `unknown: Error: Task timeout for: [object Object]` — the old message named neither the file nor the phase — is gone: every timeout/stall now names the file, reports elapsed time and whether the process burned CPU (queued/CPU-bound) or was blocked, and **a collection failure now exits 1 before any test runs** instead of reporting a green suite that never executed most of the tests (opt out with `MAGIC_TEST_ALLOW_PARTIAL=1`)
- feat(collection): progress-based deadline extension — an item whose budget expires while OTHER items are still completing is slow (queued behind siblings on a CPU-limited container), not stuck, so its deadline is re-armed; a new stall watchdog (`MAGIC_TEST_STALL_TIMEOUT`, default 90 s) aborts the batch only when _nothing_ completes, and ends the await instead of waiting out an uncancelable import
- feat(collection): import concurrency is derived from the effective CPU count (`MAGIC_TEST_COLLECTION_CONCURRENCY`) instead of a hardcoded 50 — 50 concurrent dynamic imports on a 1-CPU container is what blew the per-file budget; unchanged at 50 on ≥13-core machines
- perf(workerPool): worker count is bounded by the cgroup CPU quota _and_ the memory limit (`MAGIC_TEST_WORKER_MEM_MB`, default 512 MiB/worker) — a 1-CPU container got 4–6 workers before; load-adaptive throttling now uses per-container PSI/CFS-throttling/anon-memory signals that stay meaningful on CI, and the blanket "disable adaptive on CI" only applies to the host load-average branch (`MAGIC_TEST_ADAPTIVE=0` remains the full opt-out)
- perf(prewarm): prewarm threads scale with the effective CPU count (`MAGIC_TEST_PREWARM_WORKERS` still wins); svelte barrel-compile concurrency likewise (`MAGIC_TEST_COMPILE_CONCURRENCY`)
- feat(t): budgets (discovery/per-test/worker round-trip) are raised on small containers and under measured pressure, not only on a busy host — the stock 30 s discovery budget was sized for a workstation
- feat(t): `--max-old-space-size` is derived from the cgroup memory limit (divided by the isolate count, never raising Node's default) so a small container gets a catchable `JavaScript heap out of memory` instead of an uncatchable OOM-kill (exit 137); `MAGIC_TEST_MAX_OLD_SPACE_MB` overrides
- feat: `MAGIC_TEST_THREADPOOL_SIZE` pass-through for `UV_THREADPOOL_SIZE` (deliberately not auto-derived), `MAGIC_TEST_CGROUP_ROOT` to point detection at a fixture/sandbox layout
- feat(cache): `MAGIC_TEST_CACHE_DIR` moves the compile cache out of `node_modules` (cwd-relative, must stay inside the project) so CI can cache compiled artifacts between jobs — `npm ci` deletes `node_modules` wholesale, which otherwise forces a cold, timeout-prone run

#### 0.3.65

- feat(cli): `t --filter`/`--files`/`-f` restricts a run to specific test files and/or dirs (repeatable; union of all matches) — e.g. `t -p -f test/lib/caches` or `t -p -f test/lib/caches/cache.ts`; the auto-generated .d.ts type-check suites are skipped while a filter is active, and invalid paths (missing, outside `test/`, non-test extension, `.d.ts`) fail fast with a clear error; note: when passing `-f` through `npm run`, prefix with `--` (`npm run test -- -f ...`) or npm silently swallows the flag and runs the full suite
- feat: `has.start(prefixes)` / `has.end(suffixes)` checks — `has.start('1.')` passes when the string or number starts with every given prefix (works with numbers too; multiple prefixes must all match), `has.end(suffix)` mirrors it for suffixes
- feat(coverage): `printTextReport`/`coverage()` now return the rendered report table and honor `opts.print` (default true); results can be asserted on instead of monkey-patching process.stdout
- feat(stats): stats helpers (`info`, `readRunSummary`, `writeRunSummary`, `formatRunSummary`) made async so the per-suite report prints without racing parallel tests
- feat(run): print each suite's results as it completes, plus a final overall summary (`Ran N tests in Xms. Passed P/N P%\n` plus `Total time (including discovery): ...` when discovery exceeded the run time)
- feat(stats): `printSuite` for per-suite output, sharing the test-line printer with `info`
- feat(dom): fake WebGPU implementation for `lib/dom` — `initWebGPU` installs `navigator.gpu` (GPU: `requestAdapter`/`requestAdapterInfo`/`getPreferredCanvasFormat`), `GPUAdapter` (full feature set + core limits), `GPUDevice` (create* API, queue, error scopes, lost), `GPUCanvasContext` (configure/getCurrentTexture), and buffer/texture/view/encoder/pass plain objects that renderer code probes in constructors and render loops; exported as `FAKE_WEBGPU_FEATURES`, `FAKE_WEBGPU_LIMITS`, `createFakeGPUQueue`, `createFakeWebGPUDevice`, `createFakeWebGPUAdapter`, `createFakeWebGPU`, `createFakeGPUCanvasContext`, `getSharedFakeWebGPU`, `initWebGPU` — for testing renderers such as three.js WebGPURenderer in happy-dom without real WebGPU
- feat: component graph prewarm before test workers start (worker threads import each referenced component once into the shared disk cache); warm runs are hash-probed and pay nothing (`MAGIC_TEST_PREWARM=0` disables, `MAGIC_TEST_PREWARM_WORKERS=n` sets thread count); `MAGIC_TEST_WORKER_REUSE=1` runs a file's isolated tests sequentially in one shared worker (~40 ms mounts after the first)
- perf(workerPool): auto worker cap raised to 6 when idle (1-min load below half the cores), else 4; load-adaptive shrinking stays as the safety valve
- perf(t): skip CPU yielding (`nice`) on CI machines (no interactive work to yield to); `--nice`/`MAGIC_TEST_NICE` still wins explicitly
- perf(discovery): cache the test-dir walk structure per directory in `node_modules/.magic-test-cache/discovery.json` (validated by dir mtime, cleared with `--clear-cache`); warm runs replace per-entry readdir/realpath/stat with one stat per directory
- perf(compile): parallel island check + process-local hit memo (mtime+size) so a persistent-cache hit is a stat instead of a read+parse+sidecar; the island check still runs on every hit for stale-island healing
- perf(run): single-walk suite isolation analysis + memoized test-file read/parse; incremental per-suite result merging (O(total tests) instead of O(suites × tests))
- fix(svelte): mount timeout safety — a mount tripping the safety timeout is marked abandoned so its late completion can't unmount a newer mount; unmount is one-shot to prevent double-unmount
- fix(svelte): live $app/stores in mounts — `page`/`navigating` now forward the current mount context's stores (ALS) with the default context as fallback, so `goto()`/`pushState` updates reach mounted components
- fix(run): isolated component tests now mount on the worker path (`runTestFnInWorker` reuses `executeTest`), so they get `{ target, component, unmount, css }` like main-thread mounts
- fix(store): `Store.get(key, def)` default parameter restored as a typed overload — returns `def` when the key is unset instead of silently returning `undefined`
- fix(errors): dedupe import error wrapping into `toImportError` — multiple test files importing the same broken module no longer pollute each other's errors; wrapped fresh with `cause` preserving code/stack
- fix: stop registering `unhandledRejection`/`uncaughtException` handlers at package import time (`src/index.ts`, `unit.ts`) — importing the package no longer exits the host process; the unit runner still installs them under `isMain`
- fix: forward captured log to stdout in summary capture so captured lines also reach the real console
- fix(run): skip non-object items in `countTestResults` — `null`/`undefined`/primitives no longer throw when dereferencing `.pass`
- fix(viteConfig): escaped-quote string end in `stripJsonComments` — track backslash parity so `\\"` doesn't end the string early and corrupt comment scanning
- fix(compile/bin): `extractImportsSync` mixed default+named imports no longer drop the default binding (`D, { A }` with per-shape const stubs); rune detection fixed (`$effect.pre`/`$effect.post`/`$derived.by` matched, entries were missing the `$` prefix); `analyzeCode` cache keyed on full-code hash instead of first-1000-chars prefix (cross-file collisions)
- fix(dom): worker preamble URL points at the emitted `.js` instead of `.ts` (TS 6.0 rewrites import specifiers but not `new URL()` literals); preamble converted from `.mjs` to `.ts`
- fix: use `@magic/fs` instead of `node:fs` across `src/`
- fix(svelte): shim fs reads now async; `$app` shim cache bounded with LRU(50); path helpers use `node:url` `pathToFileURL` (handles spaces/non-ASCII)
- refactor(svelte): move compile types to `lib/svelte/types` (`src/types.ts` re-exports); `prewarm` reuses `collectComponentPaths` from `warmComponentCompiles`
- fix(isolation): keep suite snapshots worker-safe — skip uncloneable values instead of storing raw fallbacks, drop dead accessor branches, guard `new Worker` against `DataCloneError` with no-snapshot fallback
- refactor(collector): extract `applyTestDefines`/`reportLoad-error` helpers so single-file selection reuses the same defines injection and error reporting
- fix: lazy-load happy-dom and skip the svelte rune-detection parse for components without `$state(`/`$derived(` call sites; sharding config no longer exported to the process environment
- deps: updates (oxc-parser etc.)
- test: restructured worker-death backstop/guard budget (`WORKER_BACKSTOP_MS × load scale + DRAIN_CAP_MS + OVERHEAD_MS`, 8s guard); expanded coverage tests for convert/v8read (source maps, block coverage, branch mapping, mergeFileCoverage, loadCoverage sourceMapCache); added test files for coverage filtering/sourcemaps, Svelte compile paths, worker pool saturation, isolation, persistent cache, lib/env branches, timing, WebGPU, and analysis

#### 0.3.64

- feat: `initMaplibre({ workerBundle })` makes a real maplibre-gl `Map` constructible in the DOM test environment — one call installs a fake WebGL2 context (happy-dom has no WebGL; `installFakeWebGL2` patches `canvas.getContext` so maplibre's capability probes are satisfied and its draw path runs against a no-op Proxy) plus a `Worker` polyfill over `node:worker_threads` (`installWorkerShim`) that runs the project's maplibre-gl worker bundle in a real worker thread inside an emulated Web Worker scope; the per-project `testfix/` shim directories (mapworker-entry.mjs / mapworker-preamble.mjs + inline fake-GL blocks) in downstream projects collapse to `initMaplibre({ workerBundle: require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs') })`; the worker entry is generated once per bundle path in `os.tmpdir()` because the thread needs a file on disk with absolute file: imports (the preamble resolves from whichever src/dist copy of this package runs)
- feat: more bare globals for maplibre-gl in `initGlobals` — `matchMedia` (its prefersReducedMotion getter probes the bare global; `map.easeTo()`/`flyTo()` call it from Svelte effects, so a missing global threw a ReferenceError mid-flush that aborted the state update and left `{#if map}` children unrendered), `ImageData` (tile pixel decoding), and an own `Document.prototype.body` accessor delegating to the inherited getter (maplibre probes it via getOwnPropertyDescriptor, which finds nothing on happy-dom's prototype chain)
- feat: relative imports from files living inside the compile cache (collector-transformed test files, compiled components) now resolve back against the original source tree — the cache layout mirrors the source layout (cwd-relative 1:1, `node_modules_processed` → `node_modules`), so a sibling that doesn't exist in the cache maps straight to its real location, with the usual `.ts`/`.js`/`.svelte` extension and `index` candidate probing; previously Node resolved such specifiers against the cache dir, found nothing, and the whole test file failed with ERR_MODULE_NOT_FOUND; Svelte targets compile as usual, and unmappable cache paths (`outside/`-anchored absolute paths) or missing targets fall through to normal resolution
- feat: additional browser DOM event globals — `ErrorEvent`, `WheelEvent`, `FocusEvent`, `ProgressEvent`, `AnimationEvent`, `TransitionEvent`, `PopStateEvent`, `HashChangeEvent`, `UIEvent` are now defined on `globalThis` in both the re-attach and full-init paths, alongside the existing `MouseEvent`/`KeyboardEvent`/`PointerEvent` et al.
- feat: more browser globals for DOM-dependent libraries — bare `devicePixelRatio` (maplibre-gl reads it without a `window.` prefix; missing from `globalThis` it was a ReferenceError that aborted Svelte mounts), bare `getComputedStyle` aliased to `window.getComputedStyle` (Svelte out-transitions call the bare global when starting at unmount — previously a ReferenceError that killed the test), and `Animation.cancel()` guarded to match browser behavior: happy-dom throws AbortError when cancelling a finished animation (Svelte transitions call `cancel()` inside `onfinish` to drop the dummy delay animation — the uncaught throw escaped happy-dom's event dispatch and crashed the whole test process); the `animation.finished` promise rejection is also caught so it can't surface as an unhandledRejection that exits the process
- fix: `importFile` returns `undefined` instead of the namespace object for modules without a default export — side-effect helper files (DOM shims, shared fixtures, locks) previously failed the run with E_EMPTY_SUITE, the collector now skips them
- fix: svelte event helpers `input` / `change` / `checked` define `value` / `checked` as writable, matching real browser properties — strict-mode handlers (e.g. input transform hooks) that write `currentTarget.value` no longer throw TypeError
- deps: oxc-parser 0.160.0 → 0.161.0

#### 0.3.63

- fix: improve shutdown signal handling for child processes — spawn child detached so it leads its own process group (POSIX), extract signalChildTree() for clean SIGTERM/SIGKILL dispatch, add .unref() to escalation timer so it doesn't keep the process alive after a clean stop
- fix: prevent event loop starvation during d.ts type checking by running checks sequentially with setImmediate yields instead of Promise.all, bounding signal latency to a single file's check time

#### 0.3.62

- fix: cold-cache race in the compile write queue dropped whole test files — a batch `flush()` triggered by a different file's `write()` consumed the pending entry of an in-flight compile, and the following `flushPath()` no-oped while the batch's `mkdir` + write was still in flight; the caller then wrote the `.map` sidecar (no mkdir of its own) and handed the import URL out before the compiled `.js` landed, so `writeAtomic`'s `open()` ENOENTed on the freshly-raced directory, the import of that component failed, and every test file importing it (e.g. a barrel spec) was silently dropped (198 → 185 tests until the cache warmed); `flushPath` now awaits the in-flight batch flush when its entry was consumed, and `writeMapSidecar` mkdirs the parent like `writeCompiledFile` does
- test: deterministic regression for the `flushPath` contract (batch-consumed entry, pending entry, already-flushed entry) — the batch-consumed case fails 20/20 against the unfixed queue
- api: `WriteQueue` is exported alongside the `writeQueue` singleton (needed to construct controlled-size queues in tests)

#### 0.3.61

- fix: race condition when compiling svelte files

#### 0.3.60

- remove @magic-modules/pre from maybeInjectMagic lib handling

#### 0.3.59

- fix: circular node_modules svelte barrels (e.g. @systemkollektiv/components) could deadlock the whole run when a re-entry crossed an async boundary (ESM resolve hook) that drops the compile-stack context — the re-entry awaited the in-flight compile's own pending promise forever; the cycle break now also fires from the import chain threaded through resolveAndCompileImport, and any remaining pending wait is bounded (60 s) with a loud warning + cycle-break fallback instead of an infinite hang
- fix: the async compile stack is now a true stack (entries are removed on completion) instead of an ever-growing visited set that mis-fired for unrelated siblings
- feat: Vite-style query imports are now explicitly supported in the loader — `?worker&url` / `?url` export the target's file URL as the default export (the worker script is never evaluated, so no `self` dependency and no silent `undefined`), `?worker` exports a factory that fails fast with an actionable error on instantiation, `?raw` / `?inline` export the file contents as a string; unknown query suffixes keep the previous pass-through behavior and query-less specifiers are untouched
- fix: import-path compiles (components compiled only as dependencies of a mount, and barrel-compiled exports) now persist the canonical content — trailing `sourceMappingURL` comment plus the `.map` sidecar — so V8 coverage remaps them to source instead of reporting 0%; a polluted cache no longer needs a manual wipe to recover
- fix: island integrity now also validates absolute `file:` import targets inside the compile cache (node_modules_processed mirrors), wiping or moving a dependency mirror while compiled components survived used to leave a permanently broken island (ERR_MODULE_NOT_FOUND on every mount, never re-healed); such islands now recompile and re-heal
- fix: $app/* detection for the mount page context now runs on the compiled output (raw .svelte source has its imports under `ast.instance`, so source-level AST extraction never matched and `usesApp` was always false) and also matches the shim paths that processImports rewrites `$app/*` to; the `url`/`routeId`/`params`/`data` mount props now actually reach `page` instead of being silently ignored for every component
- fix: the component test `fn` now runs inside the mounted component's $app context (`mount` returns the `ctx`, `executeTest` wraps the `fn` in `runWithContext`); interactions in the test (clicks, form submits) that re-read $app/state now see the test's url/data instead of falling back to the default context mid-render
- test: `MapListLocation`-class regression coverage lives in downstream projects (maplibre `?worker&url` graph + @systemkollektiv barrel); regression test for page context props surviving interaction (PageDataTest); self-test suite green (2941 tests)

#### 0.3.58

- fix: the ESM loader now serves `.svelte.js` files from the compile cache verbatim instead of re-transpiling them, the re-transpiled in-memory source was longer than the on-disk file, so V8 coverage offsets remapped against the on-disk source map produced phantom uncovered statements/branches/functions (some past EOF), capping branch coverage of Svelte projects at ~94% no matter how many tests were added
- test: regression for verbatim serving of cache `.svelte.js` files (plus transpilation of `.svelte.js` files outside the cache, which is unchanged)
- perf: the auto worker pool is capped at 4 workers by default and adapts to system load (halves between 1× and 2× the core count, drops to 1 above that; `MAGIC_TEST_ADAPTIVE=0` or CI disables it), a test run no longer saturates the cpus
- feat: `--nice` / `MAGIC_TEST_NICE` (default 10): on macOS/Linux the run is wrapped in `nice` when the machine is busy at spawn (1-min load average above half the cores) so the user's own work stays responsive; on an idle machine the suite runs at full speed; `--nice 0` / `MAGIC_TEST_NICE=0` disables throttling
- fix: on a busy machine at spawn the wall-clock budgets are bumped, per-file discovery/import 30 s → 120 s, per-test 30 s → 300 s, worker round-trip backstop 120 s → 600 s, a starved run is slow, not hung; explicit `MAGIC_TEST_DISCOVERY_TIMEOUT` / `MAGIC_TEST_TIMEOUT` / `--timeout` / `MAGIC_TEST_WORKER_TIMEOUT_MS` still win
- fix: the getTestTimeout tests no longer leak their MAGIC_TEST_TIMEOUT mutation into the ambient process env, a leaked delete downgraded every later test in the process to the stock 30 s default
- test: worker-pool, E2E-child and DDL-watchdog deadlines now scale with the load, so the suite stays green on a busy machine (tight contracts unchanged on an idle one)
- perf: components are no longer recompiled on every mount, compileSvelteWithWrite checks the persistent compile cache first (mtime+size fast path, hash authoritative), so an unchanged .svelte file costs a stat instead of a full compile + file write + manifest rewrite; set MAGIC_TEST_COMPILE_CACHE=0 to restore the old always-recompile behavior
- fix: the compile-cache manifest is updated under a cross-process file lock with a fresh disk read inside the lock, concurrent workers could previously clobber each other's entries, silently losing cache entries (phantom misses and duplicate compiles)
- fix: a cached compile is only served when the source hash still matches (hash cache entries are stat-validated, so a rewritten file within one mtime tick is detected) and when its compiled relative imports still exist, deleted sibling components no longer leave stale imports behind
- fix: the compile cache is invalidated when the installed svelte version changes; sources outside the project root (pnpm store, monorepo siblings, /tmp fixtures) are cached under outside/ in the cache directory instead of being scattered into the project tree
- perf: TypeScript transpilation (.ts / .svelte.ts / .mjs) is cached persistently by content hash, a warm run transpiles nothing that a previous run already transpiled
- perf: vite/tsconfig alias resolution is cached per project root (revalidated with 2-3 stat calls per resolve), removes multi-second tail latency from suite startup on projects with many aliased imports
- perf: happy-dom is loaded lazily and the svelte rune-detection parse is skipped for components without $state( / $derived( call sites
- fix: sharding configuration is no longer exported to the process environment, child processes spawned by tests could inherit a sharded view of the suite
- test: self-tests for the persistent manifest (hit/miss, invalidation, stale sweep, outside/ anchoring), cache-aware compile (no rewrite on hit, css parity, stale-island healing, kill switch), transpile cache, and the alias cache lifecycle
- test: sveltekit navigation tests capture the URL into component state after pushState (instead of reading the page proxy at render time, which the global flush queue could evaluate under a foreign context) and run sequentially with a context reset between tests

#### 0.3.57

- @magic/deep mutated the values passed to is.deep.equal, leading to irregular test results in narrow edge cases
- update dependencies

#### 0.3.56

- fix: rare DDL watchdog flake ("waiting: false"), `globalThis.__DDL` (the 5s-watchdog singleton held by test/lib/svelte/compile/ddl.ts) is now in the isolation skipProps list, so a sibling isolated test's snapshot/restore cycle can no longer delete it mid-test
- fix: snapshot/restore no longer deep-clones `WebAssembly`, `Intl`, `Atomics`, `customElements`, or the shared happy-dom window, deep cloning turned them into broken shells (`WebAssembly.Module is not a constructor`, dead `WeakRef`s inside a cloned window) that restore installed over the real globals
- fix: localStorage/sessionStorage are captured as entries and re-populated into the LIVE storage on restore instead of being replaced by a clone whose private state is empty
- fix: worker postMessage payloads are sanitized recursively (functions nested in a test's result/expect become their source string), a single unclonable value previously threw DataCloneError and killed the worker mid-batch, losing every remaining test of the file
- fix: the globals detector no longer false-positives on global names inside string/template literals, comments, or as identifier substrings (`globalStartTime`, `windowWidth`, `subprocess.`), fewer suites routed to unnecessary workers
- test: deterministic regression for the __DDL restore race, storage restore, skipProps additions, and payload sanitization
- feat: `--exclude` / `-e` now also applies to the auto-generated .d.ts type tests, excluded dirs and files are not collected or checked
- feat: .d.ts tests now use types declarations from tsconfig.json of the tested repository

#### 0.3.55

- importing virtual: modules does not crash the test suite, instead an empty module is returned, better than nothing...

#### 0.3.54

- update dependencies

#### 0.3.53

- feat: local c8 replacement, v8 coverage reader with source-map remapping and istanbul text report
- feat: coverage stats + summary output, results-file handoff between processes
- feat: drop c8 dependency, test:native now uses `t --native`
- feat: local coverage via NODE_V8_COVERAGE, add `--native` flag, summary printed after coverage
- feat: cover stats summary, coverage table, results file output
- chore: replace functions with const declarations
- .gitignore: ignore /coverage and /.plans only in top dir
- update dist

#### 0.3.52

- feat: default worker reuse on, a file's isolated tests now run sequentially in one shared worker by default (faster, ~22 s → ~15 s wall time on a 159-test SvelteKit suite). Set `MAGIC_TEST_WORKER_REUSE=0` to force one fresh worker per test (full per-test isolation).
- fix: remove run-tests.sh
- test: silence console.log for info message test
- fix: replace canvas with @napi-rs/canvas
- update dependencies, formatting and linting uses ox toolchain now.
- fix: stop watchdog from pinning test process (f33b2aac)
- bin/lib/registerLoader: avoid deprecated version of mod.register, better error handling (a88b264b)
- src/bin: fix CLI execution checks, use `fs.realpathSync` instead of `urlToFilePath` (cb06d19b)
- feat: type-check .d.ts files in every test run (204d331a)
- add overrides for glob and minimatch (1a556be4)
- pkg, oxlint.config.ts: use @magic/lint, update dependencies (d04b2671)
- src/run.ts: export `getShardForTest` for testing (918dc0aa)
- remove magic-string dependency, comes from svelte (7823d6ca)

#### 0.3.51

- feat: changed usage of `--production` / `-p` flag, reads prod mode from CLI arg instead of `NODE_ENV`, sets `MAGIC_TEST_ENV`; SvelteKit dev/prod sentinels read `MAGIC_TEST_ENV` instead of `NODE_ENV`
- feat: synthesize `$app/env/private` and `$app/env/public` from `src/env.ts`, parses top-level `defineEnvVars` keys from `src/env.ts` (cached per project root), emits temp module files exporting `process.env.<var>` at module-evaluation time
- feat: support remote module URLs and raw string Vite defines, materialize remote `http/https` modules as local cached files; rewrite relative specifiers in remote sources to absolute URLs; keep `http/https` alias targets verbatim; parse Vite define values as JSON when possible, keep raw strings otherwise
- deps: update dependencies
- chore: switch from ESLint to Oxlint
- fix: replace `@typescript-eslint/parser` with `oxc-parser` for static source analysis (import/export extraction, module-state mutation checks, Svelte rune & compiled-output detection). `oxc-parser` is the same parser oxlint is built on, ~3× faster than the previous one.
- chore: update tsconfig for VS Code linting of @types/node types
- chore: remove Travis CI and AppVeyor configs
- docs: add `MAGIC-TEST-SKILL.md` and reference it in README.md

#### 0.3.50

- feat: add -s, --slow, --timing flag to get slow test information
- feat: `has.not`, negated versions of every `has.*` check: `has.not.property`,
  `has.not.properties`, `has.not.any`, `has.not.nested`, `has.not.string`,
  `has.not.at`, `has.not.key`, `has.not.keys`, `has.not.includes`,
  `has.not.oneOf`, `has.not.matches`. Each `has.not.X(...)` passes exactly when
  the matching `has.X(...)` would fail (pure logical negation).
- feat: `has.at(index, checks[])`, an array of checks now passes only when
  every check matches the array element

#### 0.3.49

- fix: prevent maximum call stack size exceeded in collectComponentPaths

#### 0.3.48

- perf: component import graphs, per-process memoization of resolved import
  paths, larger in-memory LRU caches, and cross-worker reuse of the persistent
  compile cache: a test worker now reuses compiled output recorded by a
  sibling worker instead of recompiling the shared package barrels from
  source. On a cold 159-test SvelteKit app this cut worker compile work from
  ~183 s CPU to ~96 s (4,690 → ~278 traced resolve/compile operations).
- perf: barrel wrappers are now persistent. `compileBarrel` writes the
  generated wrapper to the standard temp location and records it in the
  manifest (keyed by the barrel file hash), and barrel exports are recorded
  per file, so a warm run skips the multi-second export-graph walk and the
  per-worker recompilation of a barrel's svelte exports entirely. The wrapper
  location change is safe: stale caches simply re-record on first use.
- perf: `compileSvelteWithWrite` (the warmup path) records its output in the
  persistent cache, so test workers hit the compiled app components instead
  of recompiling them per worker.
- perf/robustness: compile-cache writes are atomic (temp + rename), the
  manifest reloads when a sibling worker writes a newer one, and manifests
  are merged on save so concurrent workers no longer clobber each other's
  entries.
- feat: prewarm component graphs before test workers start, a small pool of
  worker threads (default 4) imports each referenced component once and
  records the compiled graph in the shared disk cache, so test workers reuse
  it instead of all recompiling the barrels from source. The redundant
  per-worker barrel import was the dominant cold-run cost and, under machine
  load, pushed component tests past the per-test timeout. The prewarm is
  skipped automatically when the cache is already warm (hash probe), so warm
  runs pay nothing. `MAGIC_TEST_PREWARM=0` disables it, `MAGIC_TEST_PREWARM_WORKERS=n`
  sets the thread count.
- feat: `MAGIC_TEST_WORKER_REUSE=1`, run a file's isolated tests
  sequentially in one shared worker instead of one fresh worker per test.
  The first mount pays the one-time component-graph cost, subsequent mounts
  reuse the imported modules (~40 ms each): ~22 s → ~15 s warm wall time on
  a 159-test SvelteKit suite, and far fewer rotating per-test timeouts under
  machine load. Batched workers pre-import the referenced component modules
  before the first test, keeping the one-time cost outside the per-test
  timeout budget. Trade-off: batched tests share module-level state, so it
  is opt-in for stateless/props-driven component suites. Default (off) keeps
  full per-test isolation.
- fix: svelte-only barrel generation, the per-export compile raced a 30 s
  timeout that silently emitted an `export const X = {}` placeholder on
  expiry, and the broken result was persisted to the resolve-transform
  cache, hiding the export (`X is not a function`) in every later run until
  the cache was cleared. The budget is now 90 s, a timeout logs a warning
  instead of degrading silently, and a degraded transform is never recorded
  (the next run retries).

#### 0.3.47

- fix: coverage attribution for .ts/.svelte modules, removed the per-module
  `globalThis.addEventListener` shim that the loader prepended to the in-memory
  source. The prefix (absent from the on-disk file) shifted every V8 coverage
  offset, so c8 reported phantom uncovered import lines and missed
  async-continuation code. `initGlobals()` already installs those globals at
  loader init, so the shim was redundant.
- fix: component tests can now mount components with side-effect asset
  imports (e.g. a root layout doing `import '../app.css'`), the Svelte
  compile pipeline drops side-effect CSS/asset imports (no Node.js equivalent)
  instead of failing module resolution.
- fix: compiled output for sources outside the project (e.g. file:-symlinked
  node_modules packages) no longer escapes the .magic-test-cache directory
  via `../` path segments and dumps `.svelte.js` files into the project tree.
- test: regression tests for processImports side-effect handling

#### 0.3.45

- better handling of _unknown_ string in svelte components
- update dependencies

#### 0.3.44

- add sveltekit server store support, allowing sveltekit apps to test server side code paths

#### 0.3.43

- feat: support context factory function in mount() with target/props
  - Add ContextInfo type (target HTMLElement + processed props)
  - Add ContextOption type: static Record or factory (info) => Record
  - Update mount() to accept factory, resolve after prop processing
  - Use Reflect.ownKeys to preserve symbol-keyed contexts (e.g., svelte-maplibre)
  - Propagate ContextOption through executeTest/prepareTest/test types

- fix(tsLoader): resolve bare package specifiers from CACHE_DIR against real node_modules
  - Add resolveRealPackageEntry() helper reading package.json exports/map/main/module
  - In resolveImpl: detect when parentURL is inside CACHE_DIR and specifier is bare
  - Fall back to real node_modules for such imports (cache mirror has no package.json)

- feat: add MAGIC_TEST_VERBOSE_ERRORS for detailed import/runtime diagnostics
  - In readRecursive: log error codes and full error stack when MAGIC_TEST_VERBOSE_ERRORS env var is set
  - In unit: print import/runtime error details when MAGIC_TEST_VERBOSE_ERRORS env var is set

- fix: initialize DOM globals before importing test files (main process and workers)
  - Test files that only type-import @magic/test never triggered the index module's initDOM() call, so DOM-dependent source imports (e.g. svelte) failed with "window is not defined"
  - initGlobals is idempotent, so early initialization in importFile/importFileInWorker is safe

- fix: stop mutating shared ESM failure errors in import error messages
  - Node caches failed module evaluations: several test files importing the same broken module reject with the SAME Error instance, and mutating it prepended "Failed to import test file: X" once per file, polluting every reported error
  - Wrap the original error in a fresh one (preserving code and stack via cause) in readRecursive and importFileInWorker

#### 0.3.42

- src/run/lib/prepareTest: add componentContext to returned args
- remove unused componentContext args
- test: fix expected values for Derived and Input
- perf: pre-compile svelte components before test run
- perf: cache resolveSvelteOnlyExports results on disk (keyed by content hash) to skip per-file AST parse during test collection on warm runs
- perf: increase component pre-compile concurrency from 2 to 6
- feat: support context option for component tests
- fix: resolve bare svelte imports to client runtime in ts loader
- tsconfig: remove allowSyntheticDefaultImports and allowImportingTsExtensions, add types/node
- remove TestComponent.svelte from testFixtures/barrelFixtures, is in testFixtures/components
- format

#### 0.3.41

- svelte component coverage fully fixed, 0.3.40 was using the wrong paths
- move test/.fixtures to src/lib/svelte/testFixtures to make them exposed to c8 coverage

#### 0.3.40

- fix svelte component coverage by pointing sourcemaps back to .svelte components

#### 0.3.39

- change c8 to use --all flag
- change c8 to not include dist by default

#### 0.3.38

- fix imports of svelte components, they only have a default export. resolveSvelteExports now handles this correctly.
- update dependencies

#### 0.3.37

- svelte mount now correctly resolves # imports map from package.json

#### 0.3.36

- fix: add null guards for TypeScript strict mode in getSvelteExports tests

#### 0.3.35

- works with sveltekit ^3.0.0
- feat: add package.json imports support and module resolution (feat)
- feat: add svelte shims: $app/env added, also resolves as $app/environment
- move test fixtures to test/.fixtures
- chore: update dependencies

##### 0.3.34

- has subfunctions now allow either predicate functions OR literal values to be checked

##### 0.3.33

- update dependencies

##### 0.3.32

- make svelte optional again

##### 0.3.31

- feat: add deadlock detection system (ddl)
- feat: integrate ddl into cache, compile, and import pipeline
- feat: integrate ddl into resolve and package export pipeline
- feat: add loader init, warmup, and $app resolution
- feat: add addEventListener/removeEventListener to globals
- fix(svelte): remove console.error from pathUtils
- fix: add null guard and directory fallback in pathUtils
- fix: update registerLoader usage
- fix: remove REGISTERED message from tsLoader
- fix: fix tsc and eslint errors

##### 0.3.30

- fix(svelte): resolve $app imports to shims instead of @sveltejs/kit runtime (fixes ERR_MODULE_NOT_FOUND in tests)
- fix(svelte): skip non-default exports from .svelte files in barrel compilation (TypeScript types erased at runtime)
- fix(vite): inject $app alias into vite aliases for resolveAlias fallback
- style(svelte): use @magic/fs instead of node:fs for consistency
- fix(c8): correctly order argv for c8 runs.

##### 0.3.29

- feat(svelte): extract pathUtils with shared path resolution helpers (resolveFilePath, EXTENSION_CANDIDATES, FALLBACK_CANDIDATES, isSkipPattern)
- feat(svelte): extract fileWriter module for compiled file output with source map support
- feat(svelte): add resolveNodeModulesRelativeImportsPreprocessor for fixing '..' imports in node_modules
- feat(cache): add dedup function for concurrent promise deduplication
- refactor(svelte): extract loadViteConfig to shared module, consolidate getViteDefine and loadViteDefine
- refactor(svelte): remove resolveViteAlias, consolidate into resolveAlias
- refactor(svelte): use visitor pattern in resolveSvelteOnlyExports (traverseExports + ExportVisitor)
- refactor(svelte): use pathUtils in resolvePackageExport, fix .mjs resolution
- refactor(svelte): update tsLoader to use resolveAlias with includeShims and extractImportsSync
- refactor(svelte): use shared helpers across compile modules (getTempFilePath, fileWriter, processImports)
- fix(svelte): add includeShims option to resolveAlias for bare imports
- fix(vite): vite defines now correctly set in globalThis, by calling JSON.parse during assign.

##### 0.3.28

- fix: $lib/types.js -> the .js gets removed before appending the correct extension
- regression fix: version spec check now correctly errors with expected type again.
- update dependencies

##### 0.3.27

- fix: exclude .d.ts files from test discovery (passed .ts filter, caused import failures)
- fix: always exclude .d.ts from c8 coverage (user --exclude can no longer remove it)
- refactor: restructure c8 exclude logic in t.ts
- chore: move changelog from README.md to CHANGELOG.md (650 lines extracted)

##### 0.3.26

- add customElements to happy-dom globals

##### 0.3.25

- fix: use @magic/types for more type comparisons
- feat: make expect accept an array of typechecks
- test: make more files testable by extracting pure functions
- update dependencies

##### 0.3.24

- feat: show total time including test discovery overhead
- feat: add progress tracking for test discovery
- feat: add DISCOVERY_TIMEOUT env var to control test discovery timeout (default: 30s)
- perf: cache getViteDefine results

##### 0.3.23

- 0.3.22 caused tests to fail because viteconfig was not loaded correctly and lead to recursive imports

##### 0.3.22

- feat: make restoreProperties method public on Isolation class
- fix: move BigInt check before other type checks in makeSafeClone
- refactor: use pathToFileURL for ESM config imports
- refactor: use wrapTest helper consistently in suite
- refactor: simplify suiteHasBeforeAllOrAfterAll condition
- refactor: extract hasFixedPort helper in isolationChecks
- refactor: extract restoreProperties helper
- refactor: deduplicate evaluateWorkerResult by re-exporting evaluateTestResult
- refactor: use CACHE_DIR constant for test temp files
- refactor: use dynamic imports instead of manual config parsing
- refactor(http): extract makeRequest helper to deduplicate get/post
- refactor(mount): handle Svelte 5 snippets properly
- test: fix test type errors for HTMLElement click function
- test: update fixtures for improved test harness
- update dependencies

##### 0.3.21

- various build performance improvements, especially for svelte components
- add timing traces with MAGIC_TEST_TRACE env var and --trace CLI flag
- add promise-based caching via CacheManager
- consolidate worker pool into single source
- centralize caching in CacheManager at tsLoader level
- increase default test timeout to 30s
- fixed tsLoader .ts file handling
- add more tests for @magic/test itself
- implement persistent disk cache in node_modules/.magic-test-cache
- parallelize import resolution, barrel exports, and fs.exists checks
- cache fs.exists results, processImports results, and resolveViteAlias results
- skip writing unchanged files during compilation
- consolidate caches into single pendingPromises map
- add more tests for @magic/test itself
- update dependencies

##### 0.3.20

- prevent double-compilation of svelte components
- update dependencies

##### 0.3.19

- svelte edge cases
- custom test defines for globals

##### 0.3.18

- better resolution for imported dependencies in tests, especially <script> tags in svelte components that export functions/variables
- update dependencies

##### 0.3.17

- update test discovery, had edge cases where tests were not found

##### 0.3.16

- better kill handling for workers and child_process
- README fixes
- remove @systemkollektiv devDependencies, those packages are private for now
- update dependencies

##### 0.3.15

- fix import of .svelte.js/.ts files if js/ts extension is omitted

##### 0.3.14

- fireEvent function now correctly handles various addEventListener event types

##### 0.3.13

- update dependencies

##### 0.3.12

- make svelte optional for consumers
- update dependencies

##### 0.3.11

- performance improvements, better checks if tests need to be isolated
- fix timing issues in isolation code
- replace regex code checks with ast checks
- add `has` functionality for object checks
- update dependencies

##### 0.3.10

- fix more edge cases in svelte compilation steps
- add .css import support
- update dependencies

##### 0.3.9

- fix imports of test/index.(mjs|ts|js) files

##### 0.3.8

- add `--workers` flag to control max parallel workers (default: auto-detect CPU count)
- canvas polyfill works properly in happy-dom environment
- svelte: resolve svelte-only package exports
- svelte: fix import chain handling for components
- version: check if Lib is missing exports
- worker isolation: beforeAll and afterAll run in workers directly
- before fields in tests get awaited if they return a raw promise

##### 0.3.7

- advanced worker isolation, executing minimum number of needed workers for tests. lots of internal changes to achieve this.

##### 0.3.6 - broken

- tried implementing better isolation

##### 0.3.5

- better tsLoader resolve mechanism

##### 0.3.4

- also run registerLoader in workers

##### 0.3.3

- replace all import .ts with .js
- some test output fixes

##### 0.3.2 - BROKEN: some .ts references for worker.ts and unit.ts

- publish dist dir with .js files for consumers.

##### 0.3.1 - BROKEN, dist dir missing

##### 0.3.0 - BROKEN. node can not strip types in node_modules...

- added html support (using happy-dom, experimental!)
- added svelte support (experimental!)
- various improvements to test logic and structure of internal lib
- more tests.

##### 0.2.30

- allow tests to be written using typescript, .ts files can be test files now.
- add some internal tests
- update dependencies

##### 0.2.29

- tryCatch: pass on empty args
- update dependencies

##### 0.2.28

- use node:module register function for loader, allowing use of the --import flag instead of soon deprecated --loader.

##### 0.2.27

- allow resolving .js files as .ts files, this mimics typescript .js file resolver
- update @types/node

##### 0.2.26

- update dependencies

##### 0.2.25

- update dependencies

##### 0.2.24

- fix @magic/core tests on windows.

##### 0.2.23

- readd npm run prepublishOnly task
- update dependencies

##### 0.2.22

- add comprehensive typescript types
- rework some functionality to be typesafe and typeguarded
- update dependencies

##### 0.2.21

- update dependencies

##### 0.2.20

- update dependencies

##### 0.2.19

- update dependencies
- add unused http.post. probably should replace http with fetch...

##### 0.2.18

- add missing fs.statfs, fs.statfsSync and fs.promises.constants to test/spec
- update dependencies

##### 0.2.17

- remove calls and coveralls-next, c8 takes care of coverage.
- update dependencies

##### 0.2.16

update dependencies

##### 0.2.15

- update dependencies
- percentage outputs print nicer numbers
- added http export that allows http requests in tests. only supports get requests for now.

##### 0.2.14

update dependencies

##### 0.2.13

update dependencies

##### 0.2.12

update dependencies

##### 0.2.11

update dependencies

##### 0.2.10

@magic/test can now test @magic/core again

##### 0.2.9

update dependencies

##### 0.2.8

update dependencies

##### 0.2.7

- update dependencies
- replace coveralls with coveralls-next

##### 0.2.6

update dependencies

##### 0.2.5

- update dependencies
- @magic/core is a dev dependency now.

##### 0.2.4

- lib/version: spec can have objects defined with ['obj', false], which will test the parent to be an object,
  but does not test the key/value pairs in the object.
- maybeInjectMagic: made magic injection more robust and much faster if magic is not being used.
- t -p now does not show the coverage information

##### 0.2.3

update dependencies

##### 0.2.2

spec values can be functions, allowing arbitrary equality testing to be executed by @magic/test.version

##### 0.2.1

- internal restructuring
- tests now output their run duration
- add @magic/error dependency and export it from index
- index.js files have the same functionality as index.js files
- update dependencies

##### 0.2.0

- update dependencies
- version now tests spec and lib in a single run.

##### 0.1.77

update dependencies

##### 0.1.76

update dependencies

##### 0.1.75

update dependencies

##### 0.1.74

update dependencies

##### 0.1.73

update dependencies

##### 0.1.72

update @magic/types and intermediate deps to avoid circular dependency

##### 0.1.71

update dependencies

##### 0.1.70

update dependencies

##### 0.1.69

import of magic config should work on windows

##### 0.1.68

update @magic/core to fix tests if magic.js does not exist

##### 0.1.67

- silence errors if magic.js does not exist

##### 0.1.66

- better handling if magic is not in use

##### 0.1.65

- update dependencies
- testing of @magic-modules is now built in.
  if @magic/core is installed, the tests will "just work" and return html for @magic-modules

##### 0.1.64

update dependencies (@magic/fs)

##### 0.1.63

update dependencies (c8)

##### 0.1.62

- add html flag to tests, now @magic-modules can be tested \o/
- update dependencies

##### 0.1.61

update dependencies

##### 0.1.60

- bump required node version to 14.15.4
- update dependencies

##### 0.1.59

update dependencies

##### 0.1.58

update dependencies

##### 0.1.57

update dependencies

##### 0.1.56

update dependencies

##### 0.1.55

update dependencies

##### 0.1.54

update dependencies

##### 0.1.53

update dependencies

##### 0.1.52

- update dependencies
- remove hyperapp from exports.

##### 0.1.51

- update dependencies

##### 0.1.50

- remove @magic/css export
- update c8

##### 0.1.49

update @magic/css

##### 0.1.48

bump required node version to 14.2.0
update dependencies

##### 0.1.47

update c8, yargs-parser

##### 0.1.46

update @magic/css

##### 0.1.45

security fix: update dependencies, yargs-parser.

##### 0.1.44

update dependencies

##### 0.1.43

update dependencies

##### 0.1.42

update dependencies

##### 0.1.41

update dependencies

##### 0.1.40

update dependencies

#### 0.1.39

update coveralls, fix minimist issue above.

#### 0.1.38

update dependencies, minimist sec issue.

#### 0.1.37

fix: arguments for both node and c8 tests work. broken in 0.1.36

#### 0.1.36

c8: --exclude, --include and --all get applied correctly.

#### 0.1.35

- fix: c8 errored if coverage dir did not exist
- update dependencies

#### 0.1.34

fix: c8 needs "report" command now

#### 0.1.33

update exported dependencies

#### 0.1.32

- tests now work on windows \o/
- uncaught errors will cause tests to fail with process.exit(1)

#### 0.1.31

update dependencies

#### 0.1.30

export @magic/fs

#### 0.1.29

help text can show up when --help is used

#### 0.1.28

- package: engineStrict: true
- update cli: missing @magic/cases dependency

#### 0.1.27

remove prettier from deps

#### 0.1.26

remove commonjs support. node 13+ required. awesome.

#### 0.1.25

- currying now throws errors instead of returning them.
- update @magic/css
- update @magic/types which now uses @magic/deep for is.deep.eq and is.deep.diff

#### 0.1.24

- update @magic/css
- update c8

#### 0.1.23

update @magic dependencies to use npm packages instead of github

#### 0.1.22

update dependencies

#### 0.1.21

update @magic/cli to allow default args

#### 0.1.20

update broken dependencies

#### 0.1.19

update dependencies

#### 0.1.18

- update dependencies
- require node 12.13.0

#### 0.1.17

add node 13 json support for coverage reports.

#### 0.1.16

update @magic/cli for node 13 support.

#### 0.1.15

update dependencies

#### 0.1.14

windows support now supports index.js files that provide test structure

#### 0.1.13

windows support is back

#### 0.1.12

update dependencies

#### 0.1.11

- update prettier, coveralls
- add and export @magic/css to test css validity

#### 0.1.10

node 12.4.0 does not use --experimental-json-modules flag. removed it in 12.4+.

#### 0.1.9

- test/beforeAll.js gets loaded separately if it exists and executed before all tests
- test/afterAll.js gets loaded separately if it exists and executed after all tests
- if the function exported from test/beforeAll.js returns another function,
  this returned function will also be executed after all tests
- export hyperapp beta 18

#### 0.1.8

update @magic/cli

#### 0.1.7

- readded calls npm run script
- updated c8

#### 0.1.6

- update this readme and html docs.
- tests should always process.exit(1) if they errored.

#### 0.1.5

use ecmascript version of @magic/deep

#### 0.1.4

npm run scripts of @magic/test itself can be run on windows.

#### 0.1.3

cli now works everywhere

#### 0.1.2

cli now works on windows again (actually, this version is broken on all platforms.)

#### 0.1.1

rework of bin scripts and update dependencies to esmodules

#### 0.1.0

use esmodules instead of commonjs.

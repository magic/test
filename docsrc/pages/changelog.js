export const View = () => [
  h1({ id: 'changelog' }, 'Changelog'),

  h2({}, '0.3.76'),
  ul([
    li(
      'feat(browser): remote http(s) modules in the browser graph - resolveSpecifier passes URL specifiers through as { url } (the browser fetches them directly, the graph walk never touches disk), and MAGIC_TEST_BROWSER_ALIAS accepts URL targets (exact or * prefix), so bare specifiers can be aliased to remote modules: MAGIC_TEST_BROWSER_ALIAS="three=http://localhost:8006/three.js;three/addons/*=http://localhost:8006/addons/*" gives browser tests the SAME module instance the app loads from a remote host (URL identity), instead of a second node_modules copy',
    ),
  ]),

  h2({}, '0.3.75'),
  ul([
    li(
      'fix(browser): the import graph walk skips type-only declarations - getImportSpecifiers collected every module-source node without checking importKind/exportKind, so `import type { Test } from "@magic/test"` followed the package index into node builtins ("node builtin node:fs cannot run in a browser") and EVERY test file with a type import (the documented format) failed the browser phase; declaration-level type marks are now skipped in the browser resolver (same rule the svelte compile extractors already applied in 0.3.73)',
    ),
    li(
      "fix(browser): specifier resolution is genuinely importer-relative - the old resolveSpecifier used import.meta.resolve(spec, parent), but synchronous Node IGNORES the parent argument (the package context is always the calling module's), so every consumer's own `#` aliases and dependency versions misresolved through @magic/test's package; the resolver now implements the walk itself: `#` aliases match the importer's nearest package.json imports, bare specifiers walk node_modules up from the importer with exports conditions (browser/import/module/default) - pinned by fixture tests from outside the package",
    ),
    li(
      "feat(browser): MAGIC_TEST_BROWSER_ALIAS - ;-separated from=to specifier aliases for browser graphs (exact or * prefix; target = path or bare specifier resolved from the cwd), checked before every other rule; the escape hatch for virtual modules like SvelteKit's $app/state that have no file on disk",
    ),
    li(
      'feat(browser): MAGIC_TEST_BROWSER_ARGS - whitespace-separated extra Chromium launch flags for browser: true tests (programmatic options.args still wins); headless WebGPU now works: MAGIC_TEST_BROWSER_ARGS="--enable-unsafe-webgpu --use-angle=swiftshader"',
    ),
  ]),

  h2({}, '0.3.74'),
  ul([
    li(
      "feat(browser): the browser phase runs CONCURRENTLY with the node suites - run() starts the browser phase up front instead of waiting for all node suites to finish, in a dedicated worker thread (browserWorker.ts, spawned via runBrowserFilesInWorker). In-process concurrency was not possible: the CDP driver swaps globalThis.Event/WebSocket/queueMicrotask to the pristine Node values for the browser's lifetime, while happy-dom-based suites install their own globals over globalThis at any moment - overlapped in one thread, undici's WebSocket then constructs its events with happy-dom's Event and fails Node's brand check (an uncaught TypeError killed the run), and DOM suites would have observed the swapped values; a worker thread's globalThis is immune in both directions. Results still merge/print after the node suites settle, so the output order stays deterministic (node first, browser second); worker deaths come back as outcome.error like the runner's own contract, and the abort path awaits the in-flight phase so Chromium gets closed; pinned by a browser-less worker round-trip test (test/run/browser/workerRunner.ts)",
    ),
    li(
      'feat(browser): downloaded-browser caches are discovered, and the opt-in auto-download is wired into the runner - resolveBrowser now also scans the puppeteer cache (~/.cache/puppeteer / $PUPPETEER_CACHE_DIR) and the magic-test cache (~/.cache/magic-test-browsers / $MAGIC_TEST_BROWSER_CACHE) for already-downloaded browsers (hash-agnostic <browser>/<buildId>/<platform>/… walk, known exe names with the executable bit, still validated with --version; system browsers still win, the result carries source: downloaded) - so npx puppeteer browsers install chromium just works, no path juggling; the runner no-browser branch now honours --browser-download / MAGIC_TEST_BROWSER_DOWNLOAD=1 and downloads a cached Chromium instead of failing (the opt-in existed in install.ts but was never wired - and --browser-download itself was documented but did not exist as a CLI flag; it now does, setting the env like its sibling browser flags); the missing-browser error/skip messages name every concrete fix (system install, the npx puppeteer command, auto-download, --browser <path>, skip policy)',
    ),
    li('deps: update'),
    li(
      'fix(coverage): treat dotted names as V8 inference - V8 invents call-site names for anonymous callbacks (ws.addEventListener.once, promise .then chains), and the same inferred name repeats across distinct listeners, so a hit/miss pair within the drift window looked exactly like stale-build merge drift on a fresh build; a real identifier can never contain a dot, so dotted names are excluded from twin matching - supersedes the narrow addEventListener-only exclusion, which shipped in no published version',
    ),
    li(
      'refactor: guards in runners, probes, walkers - typeof/instanceof checks replaced with is.* guards (~50 sites), countTests/convertSuite narrow via guards (the TestObject casts are gone), walkTests takes unknown (retires a @ts-expect-error in tests)',
    ),
    li(
      "refactor(dom): type-checked fake descriptors and shim cleanup - webgpu/audio/image descriptor fields are read through is.* helpers and the shared-state slots sit behind shape guards; the $app shims' callbacks are typed with the object handlers actually receive (BeforeNavigate); timer IDs get honest union types instead of as never",
    ),
    li(
      'refactor: validate untrusted data at parse/IPC boundaries - cache manifests, lock records, bridge + dts worker results, package.json exports and run summaries are shape-checked before use, so corrupt files route into the existing fallbacks instead of masquerading as typed data; BridgeTask becomes a discriminated union (the worker narrows fields from msg.type)',
    ),
    li(
      'refactor(browser): sound types in runtime, CDP, runner - BrowserTestResult aliases TestResult (type-only import, erased at transpile) so the JSON round-trip shape is compiler-enforced; wire values (targetId, sessionId, results) are validated instead of cast; normalizeResults takes unknown[] and guards every field',
    ),
    li(
      'refactor(types): shared guards + degenerate unions - new dependency-free guards.ts (isObj/isArr/isFn) so browser-served modules can use them (is.array widens to any[], isArr does not); () => unknown | Promise<unknown> collapses to unknown - CleanupFunction/SuiteHook now state that plainly',
    ),
    li('fix(svelte): unmount in mountErrors - a leaked svelte mutex deadlocked t --native'),
    li(
      "feat(browser): the --native runner runs browser: true tests in real Chromium - processFile partitions each file's collection (partitionCollection), only node leaves convert to node:test items, and files with browser leaves are recorded; during registration runBrowserFiles executes every browser file in Chromium ONCE and each browser TestResult becomes a node:test it() asserting its already-known outcome (name = info, else the cleaned fn source; a failure re-throws Expected/Got exactly like the node runner), harness-level failure becomes one failing case, the skip policy registers nothing; the browser machinery is lazy-imported (loaded only when a browser file exists) and only the default export is routed (named exports stay node-side, mirroring the unit runner)",
    ),
    li(
      "refactor(browser): drop the Buffer shim - @magic/types 0.1.44 makes is.deep.equal compare binary data via isArrayBufferView (ArrayBuffer.isView - no Node global needed), so the runtime's globalThis.Buffer shim is gone; the browserLive typed-array test now guards the behavior end-to-end in real Chromium and pins the dependency version",
    ),
    li(
      "fix(browser): the Buffer shim compared typed arrays content-sensitively - isBuffer: () => false didn't just skip buffer comparison, it let Buffer/Uint8Array fall through to the final typeof a === typeof b check, so TWO DIFFERENT VIEWS COMPARED AS EQUAL (silent false-positive - browsers use Uint8Array, not Node Buffer, so the path is common); isBuffer is now ArrayBuffer.isView, which takes the real byte-comparison branch (different views → false, identical → true)",
    ),
    li(
      "feat(browser): parallel browser pages + per-session event routing - files run concurrently through a bounded pool (default 8; each page is a renderer process) with results/suites in INPUT order (the pool writes by index), so the merged report stays deterministic; the CDP driver routes console/exception/log events by flattened-session id (pageListeners map) instead of one shared eventBus that newPage overwrote - pages no longer clobber each other's events, and listeners unregister on page close",
    ),
    li(
      "feat(browser): importer-relative resolution + dynamic import() graph walk - resolveSpecifier uses import.meta.resolve(spec, parent) with the IMPORTING file as parent, so bare specifiers walk node_modules from the importer and # aliases resolve against the importer's package imports field (the zero-arg form resolved against @magic/test's own package.json - a consumer's own #imports aliases misresolved); getImportSpecifiers is a generic recursive AST walk collecting every module-source node (ImportDeclaration, ExportNamed/AllDeclaration, ImportExpression) with a string-literal source at any nesting depth, so dynamic import() specifiers land in the import map (template-literal and non-literal sources are skipped - not statically resolvable)",
    ),
    li(
      "feat(browser): V8 coverage from Chromium through the existing pipeline - the CDP driver starts Profiler.startPreciseCoverage BEFORE Page.navigate (about:blank target first - scripts compiled before the profiler starts are not covered), TS is transpiled with an INLINE source map (no extra .map request, real stack traces), every served file is recorded (requested path → resolved file + map + lineLengths), and page scripts are converted to the node NODE_V8_COVERAGE process-coverage format (served urls → file://<resolved>, TS files contribute source-map-cache entries) - the existing loadCoverage/convertScript/merge pipeline consumes it unchanged; the stale-build heuristic excludes V8's call-site-inferred listener names (anonymous listeners registered the same way share an inferred name - not stale-build twins)",
    ),
    li(
      'feat(browser): runner wiring - browser: true tests run in real Chromium. run() partitions each collected file (partition.ts): entries without a single browser leaf go through the exact previous path with the ORIGINAL collection (containment by construction - a suite with no browser: true anywhere behaves bit-identically), browser leaves never reach runSuite, so they cannot be worker-dispatched. The new runBrowserFiles resolves the browser once, launches ONE headless Chromium (lazily), and per file: builds the import graph (test file + runtime + filter), serves it on an ephemeral loopback file server (on-the-fly TS transpile), opens a page, polls __MAGIC_TEST_DONE__, reads the JSON results and converts them to node-shaped TestResults + a Suite that merge, print and count exactly like node results - it never throws, harness-level problems come back as outcome.error/outcome.skipped and fold into the exit code (a synthetic failure per file when the browser is missing and the policy is fail). Full browser runtime: nested suites, beforeAll/afterAll/beforeEach/afterEach, per-test before(cleanup)/after, runs, per-test timeout, shared evaluateTestResult/getTestKey/cleanFunctionString so comparison and key/msg semantics CANNOT diverge between the two paths; hook errors are logged and do not flip pass/fail (mirroring node); component → explicit error (Svelte component tests are node-only), __isolate → warn once + run (isolation is a node-worker concern). The CDP driver survives the happy-dom global shims (node:http instead of fetch; pristine WebSocket/Event/queueMicrotask swapped in for its lifetime, restored on close). CLI: --browser <path>, --browser-missing fail|skip (env: MAGIC_TEST_BROWSER, MAGIC_TEST_BROWSER_MISSING, MAGIC_TEST_BROWSER_TIMEOUT)',
    ),
    li(
      "feat(browser): per-test browser execution via real Chromium over CDP - an opt-in browser: true field on Test AND suite objects (a node's own value wins, else it inherits the nearest ancestor suite's value, default false); browser resolution is CDP-only with one rule on every OS (Chromium → Chrome → Edge, each candidate discovered via PATH/common locations/Windows registry and VALIDATED with --version before use - no Safari/WebDriver path: we test general JS in a real browser, not engine quirks); when no browser is found the default fails loudly, MAGIC_TEST_BROWSER_MISSING=skip skips (node results still stand); opt-in auto-download of a cached Chromium via @puppeteer/browsers (--browser-download / MAGIC_TEST_BROWSER_DOWNLOAD=1, cache dir MAGIC_TEST_BROWSER_CACHE, default ~/.cache/magic-test-browsers) - the dependency is optional and lazily imported, a missing install produces a clear actionable error",
    ),
    li(
      "feat(dom): render/audio/loop fakes ported from consumer test suites (arm/engine test/.mocks/fakeGL.ts) - initImageBitmap() stubs the global ImageBitmap class three/webgpu's TextureNode._getFlipYUniform touches unguarded (WebGPURenderer-on-WebGL-backend tests); opt-in because stubbing a global constructor changes instanceof semantics. initFakeXR() stubs XRWebGLLayer for three.js WebXR paths. initFakeAudio({ timeDomainFill?, frequencyFill? }) installs a fake AudioContext (+ webkitAudioContext) with the full node-construction surface (gain/analyser/buffer-source/compressor/panner/media sources, decodeAudioData, suspend/resume/close); analyser fills default to 128 and a second call retunes them without reinstalling (level is semantically meaningful - consumers inject different fills for loud vs idle). freezeRaf()/unfreezeRaf() no-op/restore requestAnimationFrame on globalThis AND window (three.js captures self as its rAF context) - happy-dom's setImmediate-based rAF keeps render loops firing between/after tests otherwise; the pair matters because a permanent freeze deadlocks sibling suites that await a frame. All opt-in, never auto-installed",
    ),
    li(
      'fix(analysis): __isolate counts for suite-level isolation analysis - testNeedsIsolation (per-test) honored it, but analyzeTestHooks only looked at before/after/beforeEach/afterEach, so an array suite whose only isolation signal was __isolate never reached runIsolatedArray and ran main-thread with snapshot/restore - racing sibling suites on shared globals (found by the freezeRaf test breaking requestAnimationFrame.ts in shared runs; the ddl tests\' "routed to an isolated worker batch" comment described behavior that never happened). Suites with hooks or global-touching fns are unaffected; ddl-style env-only suites keep their main-thread path (modifiesGlobals stays false)',
    ),
  ]),

  h2({}, '0.3.73'),
  ul([
    li(
      "fix(svelte): type-only imports are erased instead of rewritten as value imports - the import extractors treated every ImportDeclaration as a value import, so import type { Path } from '$app/types' was rewritten into a runtime import { Path } from the $app/types shim (which only provides type names), and every test file transitively importing such a module died at ESM linking with \"does not provide an export named 'Path'\" (hit downstream in @systemkollektiv/pocketbase, where the auth utils import SvelteKit's Path type); declaration-level importKind: 'type' (import type { X }, import type Def, import type * as NS) and per-specifier type marks (import { type A, B }) are now dropped in all four extractors (extractImports, extractImportsSync, extractImportedNamesFromCode, extractPureNamedImportsFromCode), covering both the async and the sync loader path; an import whose specifiers are ALL type-marked is skipped entirely and deliberately NOT treated as a side-effect import (import 'pkg' still runs); pinned by 7 tests (5 × extractImportsSync shapes, 2 × processImports end-to-end against the $app shims)",
    ),
  ]),

  h2({}, '0.3.72'),
  ul([
    li(
      "test: coverage round 3 - 89.45% → 89.67%: expectedArguments destructuring + paren-less arrow shapes (pinned via eval - the TS loader re-emits parens, so the no-paren branch is unreachable from hand-written source; also pins the first-)-cut truncation of default-arrow params), the JS-barrel re-export chains (batch/named/namespace .js re-exports, the svelte-only package IMPORT, the degraded throwing placeholder for a broken .svelte, processJsReexport visited-set reuse), persistent-cache dropManifestEntries/getCacheDir (the cache-cap eviction path), the one-call initMaplibre setup (WebGL2 + Worker shim - a SINGLE test: it mutates globalThis.Worker, and initWorkerShim is a no-op while a Worker global exists), and resolveAlias's extension-less sibling fallback (a .js import resolving to the bare file). Skipped as unreachable: the pathUtils dead ext check inside an ext!=='' guard, compiler-cache's cache-hit-only branches, the acquireLock waiter branch (OPEN_ISSUES), maybeInjectMagic's config block (needs a real magic app boot)",
    ),
    li(
      "fix(error): toImportError propagates the original error's code again - the propagation branch was gated on is.ownProp, which gates on isObjectNative, false for EVERY Error instance, so no real input ever carried its code into the wrapper. Found by the new coverage tests; pinned by them",
    ),
    li(
      'test: coverage round 2 - 88.91% → 89.45%: the phase timeline (printPhases table), import-error wrapping, acquireLock semantics, the $app paths/navigation/env shims (env via a child-process fixture config - the shim reads vite.config at module-eval time), mount error wrapping ([svelte] link wrap, plain passthrough, symbol-props rejection - as a SEQUENTIAL suite: plain-array suites run tests concurrently, and concurrent mounts race the shared svelte mutex), import-map package resolution (exact/wildcard/parent-key/directory targets), the .d.ts type-check worker message handler, and the SvelteKit request-store mock rewritten as a child-process test (the in-process fake was order-dependent: runTestCore caches loadKit per process, so a suite-level fake only won the race by luck)',
    ),
    li(
      "fix(loader): the sync loader's $app shim resolution is alive again - appShims.ts moved into the tsLoader/ subdirectory in the module split (one level deeper), but its shimsDir math still went up two levels, so resolveAppImportSync pointed at a nonexistent directory and returned null for EVERY $app/* import on the registerHooks path (dead since the split, b67afb23). Found by the new coverage tests - the sync path had no $app coverage; pinned by 10 tests (shim resolution + $app/env private/public synthesis)",
    ),
    li(
      'test: coverage round - nine new test files raise statement coverage 86.97% → 89.05% warm / 89.10% cold (acceptance bar 88.79%): the sync loader internals (appShims, queries, syncFs/syncTranspile/syncAliases), transpileCache (incl. the disk-hit path via fixed-key probes), the fake WebGL2 context, the SvelteKit request-store mock (fake-kit ready path), compileSvelteJs, the resolve-phase path normalization, the svelte-only import strategies (incl. the lazy-barrel gate), the $app/state shims, and the JS-barrel re-export walker; also pins the one-shot component unmount (P0.3)',
    ),
    li(
      'feat(runner): worker-execution ruler - MAGIC_TEST_WORKER_TRACE=1 counts and times every isolation-worker round-trip (spawn → settle) in the runner, and the worker reports its own phase breakdown (spawn→boot, bootstrap, setup, beforeAll, prewarm, run, cleanup, residual) via a FIFO message correlated by worker identity - isolation workers .terminate() after every round-trip, so --cpu-prof never flushes them and the execution phase was invisible; first measurements: run p50=8ms, the phase is contention-dominated (fixed spawn+bootstrap overhead ~290ms), not structural',
    ),
    li(
      'refactor(svelte): resolveAndCompileImport split into one strategy per phase - the 660-line module becomes entry (dedup + orchestration), resolve (import-map, $app shims, svelte client, scoped/bare packages, vite aliases, relative paths, per-specifier memo) and compile (CSS/asset classification, on-demand barrel, barrel compile, full compile with persistent record) + a shared svelteOnly module; consumer import paths unchanged; two bugs caught by the suite during the move and fixed (shimsDir relative depth, isolation test hygiene)',
    ),
    li(
      "feat(runner): timeout diagnostics for tests that time out with a FileReader/Image promise chain still pending - the failure path now reports pending native image decodes (cross-copy Symbol.for registry: count + oldest elapsed) and DOM timer health (a 0ms timer on the shared happy-dom window raced against a real-time budget - happy-dom's FileReader runs on window.setTimeout, so 'starved' discriminates scheduling starvation from native-decode contention); wired into runTestCore's catch (main and worker paths), best-effort: never throws, never changes the failure, silent when there is no DOM and nothing pending",
    ),
    li(
      'fix(dom): checked() fires input before change, like a browser - checkbox/radio activation dispatches input THEN change; the shim dispatched only change, so bind:checked (which listens for change) kept working but anything listening for input missed the event; the test asserts the dispatch order',
    ),
    li(
      'docs: $app/paths match() is a test shim, not the router - it has no route manifest, matches three built-in patterns and returns null otherwise; resolve()/asset() honor base/assets scraped from the vite config kit block',
    ),
    li(
      "fix(runner): the native runner runs every matching hook file - beforeAll/afterAll dispatch used .find() on the basename, so two hook files sharing a basename across directories silently dropped all but the first; now .filter(). The header comment documents the runner's role and its verified known divergences from the unit runner (shared evaluateTestResult keeps pass/fail decisions in sync; no sharding/throttling; NODE_V8_COVERAGE re-exec coverage)",
    ),
    li(
      'refactor(svelte): compileSvelteJs uses the shared compiler cache - it was the last module with its own svelte/compiler import cache; it now goes through compiler-cache.ts (one cache, pre-imported on the main thread, lazy in workers)',
    ),
    li(
      'fix(analysis): testWalker sees siblings of a tests/nested key - the walker skipped ALL sibling keys of an object-style suite whenever tests or nested was present, but the runner treats every key except beforeAll/afterAll/fn/tests as a suite, so isolation analysis never saw mixed object-style suites (their hooks never scanned → isolation decisions missed); the walker now treats the same keys the runner does',
    ),
    li(
      'fix(svelte): brace-balanced kit-block scraping for the $app shims - $app/env and $app/paths scraped vite.config with a non-greedy kit regex that stopped at the FIRST inner }, silently dropping every key after any nested object (kit: { files: { routes: ... } }, adapter calls with braces); the new shared shims/$app/kitConfig.ts does a brace-balanced, string-aware scan and both shims consume it',
    ),
    li(
      'docs: stale-facts pass over README and docsrc - the compileSvelte bullet shows the current async signature, npm test is no longer labelled the fast mode (fast is npm run test:ci / t -p; npm test runs coverage), changelog typo fixed (0.3.41 referenced 0.0.40, meant 0.3.40)',
    ),
    li(
      'fix(svelte): degraded barrel compiles throw the cause, not a baffling TypeError - a timed-out svelte-only barrel compile emitted export const X = {}, so the test failed with X is not a function far from the real cause, and a NON-timeout compile error was stubbed with no warning at all; the placeholder is now callable and throws the cause when used (property access behaves like the old {}), every failed compile is warned, and timeouts still mark the transform degraded so the stub is never cached',
    ),
    li(
      'fix(perf): the prewarm warm-cache probe sampled the wrong bucket - graphLooksWarm() probed the first five manifest entries under node_modules (in practice test-fixture packages: always-miss stale paths, or swept to empty), so it could NEVER return true and every warm run paid a full prewarm pass (phase delta +640ms); the probe now samples the RESOLVED COMPONENT SOURCES themselves - warm prewarm +640ms → +7ms, cold path unchanged',
    ),
    li(
      'perf: transpile memory cap 512 → 2048 MiB - headroom, not speed: a full run transpiles ~250 files per process, so the cap was never reached; bumped in both mirrored layers (async transpileCache and sync syncTranspile)',
    ),
    li(
      "fix(perf): the bench harness reports the real run, not a nested child - bench-run.mjs parsed the FIRST Ran N tests line, and nested child runners (workerE2e et al.) print their own summaries, masking the parent's numbers (reported tests=10); it now takes the LAST match. persistentCache.test.ts compares against the CACHE_DIR constant instead of hardcoding the default dir (any run with MAGIC_TEST_CACHE_DIR set used to fail it)",
    ),
  ]),

  h2({}, '0.3.71'),
  ul([
    li(
      "test(dom): the MessageChannel globals suite works with ports that lack unref() - the DOM environment exposes happy-dom's MessagePort polyfill, which has no Node unref() (and the DOM lib type used in tests doesn't declare it either), while the suite called port.unref() directly; unref now runs through an optional call, so the suite's event-loop-free-exit guarantee holds for Node's ports and the polyfill's alike",
    ),
  ]),

  h2({}, '0.3.70'),
  ul([
    li('fix: typescript code generators fixed for 7'),
    li('update dependencies (typescript 7!)'),
  ]),

  h2({}, '0.3.69'),
  ul([
    li(
      'fix(compile): svelte-only package imports are kept, never stubbed - processImports replaced them with const X = {}, a workaround from before the loader could resolve svelte-only packages, so the compiled component held an empty object and every test rendering the imported component died inside the update flush; the bare import now stays in the compiled output and the runtime loader resolves svelte-only packages through compileSvelteFile (the P1 mechanism); cached stubbed artifacts cannot survive the upgrade: the manifest pipeline stamp covers the changed compile stage',
    ),
    li(
      "fix(bin): a package svelte-condition target that is plain JS/TS is loaded natively instead of compiled as a Svelte component - packages pointing the svelte condition at a JS barrel (the svelte-easy-crop shape) were fed to the Svelte compiler, which treated the barrel's source code as template text; only raw .svelte targets need precompiling, JS/TS entries are now returned as file URLs and their inner .svelte imports go through the existing resolve+load hooks; applies to both the scoped and unscoped svelte-only blocks",
    ),
    li(
      'test(svelte): regression coverage for svelte-only package imports - unscoped, scoped, and JS-barrel (svelte-easy-crop) shapes mount and render the dependency through a consumer component, plus a compile-level assertion pinning that the bare import survives and is never stubbed',
    ),
  ]),

  h2({}, '0.3.68'),
  ul([
    li(
      "feat(svelte): component: fields and mount() accept bare package specifiers - component: 'svelte-easy-crop' (or '@scope/ui/Button') previously died with Svelte component not found; only paths and #-import-map specifiers resolved; bare specifiers now resolve through the package's svelte export condition via the collector's own resolver, so packaged components - including svelte-only packages and subpath exports - mount exactly like source components, and the prewarm warms their compile graph too; path-shaped specifiers keep their path semantics",
    ),
    li(
      'fix(cache): the compile-cache manifest lock no longer loses updates under load - the age-based steal (lock older than 10s = pathological stall) could fire against a LIVE holder whose RMW continuation was merely starved of event-loop time; the stealer commits, the stalled holder resumes and writes its stale read over the stealer commit - a just-recorded entry missing on the very next lookup; four layers now: holders heartbeat the lock while their RMW runs, the RMW re-reads and re-applies if the manifest changed underneath it, a write fence verifies lock ownership immediately before writing and REDOES the mutation under a fresh lock instead of clobbering, and lock release retries instead of orphaning the record on a transient failure',
    ),
    li(
      "fix(dts): the .d.ts check worker's bootstrap survives transient loader failures - the eval-worker bootstrap (register(loader) + import(entry)) was fire-and-forget, any hiccup became an unhandled rejection, killed the thread with exit code 1, and took EVERY pending type-check down with it; the bootstrap now awaits the registration, retries the whole sequence once after a short pause, and only then exits non-zero - which the parent turns into a descriptive rejection",
    ),
    li(
      'feat(dom): the DOM environment is built eagerly by default - at runner/worker start, before the first test module is imported; File/Blob/FormData/URL are Node-owned keys that cannot carry lazy getters, so under the lazy default a new File(...) constructed before the first DOM access produced a File from a different realm than happy-dom FileReader expects - a deterministic "parameter 1 is not of type Blob" failure in single-file runs; MAGIC_TEST_LAZY_DOM=1 restores the deferred build (plain non-DOM suites then pay no DOM cost); MAGIC_TEST_EAGER_DOM=1 is accepted as a no-op; prewarm workers stay lazy by construction',
    ),
    li(
      "fix(dom): the Image polyfill notifies addEventListener listeners and fires error on decode failure - it stubbed addEventListener/dispatchEvent to no-ops on the SHARED HTMLImageElement.prototype, so every <img> in the DOM lost event handling, and the polyfill's own load notification only ever reached the onload property handler, so every img.addEventListener('load', ...) flow in component code was untestable; decode failures dispatched load instead of error; the overrides now live on a per-window intermediate prototype, addEventListener/removeEventListener track per-instance listeners that fire alongside the onload/onerror handlers, the native dispatch happy-dom raises inside the src setter is suppressed, and window.Image === globalThis.Image",
    ),
    li(
      'feat(loader): unscoped packages that export ONLY the svelte condition (the whole unscoped Svelte-library ecosystem) resolve through the svelte compile path instead of dying with ERR_PACKAGE_PATH_NOT_EXPORTED - Node does not know the svelte condition, and a global --conditions=svelte breaks svelte itself; the loader now mirrors its scoped-package handling for unscoped bare specifiers, gated on the absence of every server-safe condition (import/browser/default/node/require) so server-safe packages keep normal resolution; the per-package answer is cached for the run',
    ),
    li(
      'fix(coverage): compiled .svelte components report real source lines - the compiler source map describes the generated code, but processImports (import rewriting) and transformForNode (_unknown_ renames) shift every offset after them before the file is written, so coverage remapped through the stale map landed past the end of the source file; both rewrites now report their edits and adjustSourceMap translates every mapping generated position through them; when a script executed content provably differs from the file on disk and no map bridges them, the report marks the uncovered-line list with a ? instead of presenting generated-code coordinates as source lines',
    ),
    li(
      'fix(prewarm): the prewarm worker registers the Svelte/TS loader itself - module.register is per-thread, so the main process registration never reached it, every .svelte prewarm import died with Unknown file extension ".svelte" under MAGIC_TEST_VERBOSE_ERRORS, and the prewarm silently warmed nothing',
    ),
    li(
      "fix(isolation): snapshots no longer corrupt function-bearing globals - deepClone drops functions (they cannot cross the postMessage boundary), so a global whose graph contains methods was restored into isolated workers as a method-less shell (d.createBuffer is not a function for every later user); such globals are now stored as a marker (the property counts as seen, so restore never deletes the worker's live value) and never installed; the fake-WebGPU slot joins the explicit skip list alongside the shared window and the timer state",
    ),
    li('update dependencies'),
  ]),

  h2({}, '0.3.67'),
  ul([
    li(
      'fix(cache): the persistent compile cache can no longer serve an artifact for a source version it was not compiled from - entries recorded the file stat at record time, so a write during the compile window (editor save, cp, git stash/pop, formatter; 25-800ms measured, most of it processImports) left the manifest describing the NEW file next to the OLD output, validating perfectly forever. compileSvelte now returns the SourceVersion it compiled (stat before the read, sha256 of those bytes) and recordCompile requires it; getCachedCompile no longer skips the hash when mtime+size match (an mtime-preserving rewrite - cp -p, rsync -a, touch -r, a restore - used to hit forever), and validation is content-based all the way down: every check recomputes the source sha256 instead of trusting a memo keyed on the file identity (dev:ino:ctime:mtime:size) - coarse-tick filesystems (ext4 updates ctime on a ~4ms tick) reproduce an identical identity across an mtime- and size-preserving rewrite within one tick, and a stale memo then keeps serving the artifact compiled from the previous version; the read is the cost of soundness',
    ),
    li(
      'fix(cache): the manifest is invalidated when the compile pipeline itself changes - the artifact is a function of the source AND of the pipeline (preprocessors, import rewriting, transforms), and a pipeline change used to leave every source hash matching with nothing to invalidate; the manifest now records a content hash of the pipeline code (content, not mtime, so installs that re-extract with fresh mtimes do not wipe CI caches; computed lazily, memoized per process; unknown never invalidates, on either side)',
    ),
    li(
      'fix(svelte): the source map is part of the compiled island - a missing .map sidecar (partial wipe, failed write) left the component hitting the cache with every import intact and every test green, while V8 coverage remapping through it silently read 0%; the island check now requires the sidecar when referenced, turning that into the recompile-and-heal path (the css sidecar stays optional by design)',
    ),
    li(
      'feat(cache): the cache dir has a ceiling and can be inspected - it had no bound at all (the sweep dropped manifest entries whose source was gone but never the files behind them), so a CI job caching MAGIC_TEST_CACHE_DIR between runs only ever grew. MAGIC_TEST_CACHE_MAX_MB (default 512, 0 disables) evicts the oldest derived files after the run down to half of it - never anything newer than the run (a compiled artifact is an import target; deleting one mid-run is an ERR_MODULE_NOT_FOUND), never the manifest/lock/discovery files - and drops their manifest entries. New t --cache prints per-bucket size, entry count, the svelte/pipeline stamps and whether they are current, orphaned artifacts, and the cap state',
    ),
    li(
      'fix(collection): the stall watchdog is armed, not polled - the setInterval poll (stallTimeoutMs/4, floor 250ms) woke the loop even while the batch was healthy and added up to a quarter of the timeout (5s at the default) on top of every abort, so a correct abort could be observed seconds late and fail its own wall-clock bound on a busy box; a setTimeout armed on the last progress and re-armed by every completion makes the bound the bound, and a healthy batch costs no wake-ups (test: the abort bound now measures the thread actual timer lag instead of os.loadavg(), which reports an idle box during a full run)',
    ),
    li(
      'test(ddl): the DDL capture tests capture for real now - ddl writes through process._rawDebug, not console.log, so the stub recorded nothing and the deep-equal check forgave the empty side; the release-order test snapshots the map array instead of holding a live reference to one a later ddlRelease splices',
    ),
    li(
      'fix(runner): a function-valued suite warns instead of silently running 0 tests - a function where tests are expected (an unawaited export default gen(), a lazy factory value) reaches the suite runner as neither array nor object: it runs nothing and reports a silent 0-test suite. Neither runner expands functions; dynamic test generation belongs at the top level of the module (const tests = await gen(); export default tests), which runs at import in every runner and turns a generation failure into a named collection error. Both runners now warn, naming the suite and showing the call',
    ),
    li(
      'fix(dts): the .d.ts type check runs on a worker thread - the TypeScript program build is a synchronous multi-second block (lib chain plus every in-program @types package) that starved the event loop of the caller: stall watchdogs fired seconds late, and any test whose wall-clock deadline landed inside the block failed on timing alone. One unref worker per process now runs the checks, torn down after 5s of idleness (the message channel keeps the parent loop referenced even unref) so the compiler stays loaded across a phase; the public API was already async and is unchanged',
    ),
    li(
      'feat(svelte): binary asset imports bind to url strings - a value import of an svg/png/font file hit the Node ESM loader and died with ERR_UNKNOWN_FILE_EXTENSION; bundler semantics say the module form of an asset is a url string: default/named imports become a const bound to the file url (namespace imports get the { default: url } form), side-effect asset imports are dropped like CSS. .wasm and .json stay out deliberately: wasm needs instantiation, json a parsed object - failing loudly beats a silently wrong binding',
    ),
    li(
      'fix(canvas): element toDataURL/toBlob rasterize via node-canvas - the happy-dom canvas cannot rasterize: toBlob handed back an empty Blob, toDataURL was equally useless, and downstream tests resorted to poking _nodeCanvas test-side. Both element-level methods now delegate to the node-canvas backing the getContext patch, created lazily on first use (a canvas that never had a context still rasterizes); toBlob delivers the window Blob so instanceof holds in tests either way',
    ),
    li(
      'fix(stats): the suite report shows nested test results - object-style suites store nested results under dotted keys (/file.ts.suiteName), and printSuite filtered every key that was not the suite name itself, so failing nested tests printed a count but never the line; the nested keys of the suite now get through, foreign suites stay filtered',
    ),
    li(
      'fix(svelte): a stale barrel-cache entry is dropped before recompiling - when the cached wrapper read failed (deleted file), the recompile ran but the stale barrelCache entry stayed, and getSvelteExports serves barrelCache.exports when present: the export list of the fresh compile was ignored in favour of the deleted wrapper one (possibly empty)',
    ),
    li(
      'fix(svelte): the DDL watchdog stays silent - the [DDL-hb] heartbeat and [DDL-waiting] dump wrote to stderr on every 1s tick while MAGIC_TEST_DDL was set, polluting the very stderr captures the DDL tests assert on. Hold/release tracking stays for diagnostics; the interval now only keeps the process informed that DDL bookkeeping is live',
    ),
    li(
      'feat(native): the node test runner reaches parity with the unit runner - it used to run a different suite: nested suite objects became junk cases, single-test objects and FN filtering were ignored, runs: and timeout: did nothing, component tests ran outside the mounted $app context, and a leaked timer could fire into a later test. Nested suites now register as nested describe() blocks with their own hook wiring; single-test objects run only when the FN env names their key (never recursed into - that would invoke fn/before hooks at conversion time with no cleanup); unawaited promise exports are unwrapped; runs: executes every run (all must pass, the last failure is reported); component fns run inside the $app context of the mounted component; every test runs in a timer-scope sweep; the virtual .d.ts type-check suites join the collection (MAGIC_TEST_SKIP_DTS_TESTS=1 disables)',
    ),
    li(
      'fix(unit): the collected test count matches what the runner actually runs - the annotation counted array lengths and every object value: nested suite objects counted as one junk test, function suite values counted as their (unrunnable) self, and single-test objects counted even when the FN filter excluded them. The count now mirrors runSuite/runTestObject: nested suites recurse, function suites count 0, single-test objects count only when the FN env names their key - and never invokes a test fn',
    ),
    li(
      'deps: updates (svelte 5.61.1, oxc-parser 0.163.0, @magic/* bumps; the glob/minimatch overrides are gone)',
    ),
  ]),

  h2({}, '0.3.66'),
  ul([
    li(
      'feat(system): container-aware resource detection (lib/system) - cgroup v2 (cpu.max, cpuset.cpus.effective, memory.max, memory.stat) and v1 (cpu.cfs_quota_us, memory.limit_in_bytes) plus the affinity mask, reduced to the binding constraint. Node reports HOST resources inside a container (os.availableParallelism() ignores the --cpus quota, os.loadavg() is not namespaced), which sized every auto-tuned knob for a machine that does not exist. New one-line env banner with -l / -s / MAGIC_TEST_ENV_INFO=1',
    ),
    li(
      'fix(collection): test files are no longer dropped silently. "unknown: Error: Task timeout for: [object Object]" named neither the file nor the phase and still exited 0; every timeout/stall now names the file, the elapsed time and whether the process burned CPU (queued/CPU-bound) or was blocked, and any collection failure exits 1 before a single test runs (MAGIC_TEST_ALLOW_PARTIAL=1 opts out)',
    ),
    li(
      'feat(collection): progress-based deadline extension - an item whose budget expires while OTHER files are still loading is slow (queued behind siblings on a CPU-limited container), not stuck, so its deadline is re-armed; a stall watchdog (MAGIC_TEST_STALL_TIMEOUT, default 90s) aborts only when nothing completes, and ends the await instead of waiting out an uncancelable import',
    ),
    li(
      'feat(collection): import concurrency derives from the effective CPU count (MAGIC_TEST_COLLECTION_CONCURRENCY) instead of a hardcoded 50 - 50 concurrent dynamic imports on a 1-CPU container is what blew the per-file budget; unchanged at 50 on >=13-core machines',
    ),
    li(
      'perf(workerPool): worker count is bounded by the cgroup CPU quota and the memory limit (MAGIC_TEST_WORKER_MEM_MB, default 512 MiB/worker); load-adaptive throttling now uses per-container PSI / CFS-throttling / anon-memory signals that stay meaningful on CI, and the blanket "disable adaptive on CI" only applies to the host load-average branch (MAGIC_TEST_ADAPTIVE=0 remains the full opt-out)',
    ),
    li(
      'perf(prewarm): prewarm threads and svelte barrel-compile concurrency scale with the effective CPU count (MAGIC_TEST_PREWARM_WORKERS / MAGIC_TEST_COMPILE_CONCURRENCY still win)',
    ),
    li(
      "feat(t): budgets (discovery / per-test / worker round-trip) are raised on small containers and under measured pressure, not only on a busy host; --max-old-space-size is derived from the cgroup memory limit (divided by the isolate count, never raising Node's default) so a small container gets a catchable heap error instead of an OOM-kill (exit 137); MAGIC_TEST_THREADPOOL_SIZE passes UV_THREADPOOL_SIZE through",
    ),
    li(
      'feat(cache): MAGIC_TEST_CACHE_DIR moves the compile cache out of node_modules (cwd-relative, must stay inside the project) so CI can cache compiled artifacts between jobs - npm ci deletes node_modules wholesale, which otherwise forces a cold, timeout-prone run',
    ),
  ]),

  h2({}, '0.3.65'),
  ul([
    li(
      'feat(cli): --filter/--files/-f restricts a run to specific test files and/or dirs (repeatable; union of all matches) - e.g. t -p -f test/lib/caches or t -p -f test/lib/caches/cache.ts; the auto-generated .d.ts type-check suites are skipped while a filter is active, and invalid paths (missing, outside test/, non-test extension, .d.ts) fail fast with a clear error; note: when passing -f through npm run, prefix with -- (npm run test -- -f ...) or npm silently swallows the flag and runs the full suite',
    ),
    li(
      'feat: refactor(imports): use #lib path alias across src/ and test/sveltekit.ts — replaced all relative ../../lib/ imports with the #lib/ package alias for cleaner imports and better IDE resolution',
    ),
    li(
      'fix(dom/webgpu): comment out unused mapped/unmap/destroy in fake buffer — commented out unused mapped tracking and mapAsync/getMappedRange/unmap/destroy methods in the fake GPUBuffer to silence lint warnings',
    ),
    li(
      'refactor(dts/typeCheckDts): add braces to switch cases in renderProbeLine — wrapped each case in renderProbeLine with {} blocks for consistency and to allow per-case const declarations',
    ),
    li(
      'test(coverage): expand convert & v8read test cases — added test cases for convertScript with source maps, block coverage, branch mapping, mergeFileCoverage merging logic, and loadCoverage returning sourceMapCache and handling block coverage',
    ),
    li(
      'test(workerDeath): restructure child backstop/guard budget logic — replaced ad-hoc timeout scaling with an explicit budget model: WORKER_BACKSTOP_MS × load scale + DRAIN_CAP_MS + OVERHEAD_MS, plus an 8s guard',
    ),
    li(
      'test: add new test files — added test files for coverage filtering/sourcemaps, Svelte compile paths, worker pool saturation, isolation, persistent cache, lib/env branches, timing, WebGPU, and analysis',
    ),
  ]),

  h2({}, '0.3.64'),
  ul([
    li(
      "feat: `initMaplibre({ workerBundle })` makes a real maplibre-gl `Map` constructible in the DOM test environment — installs a fake WebGL2 context (`initWebGL`) plus a `Worker` polyfill (`initWorkerShim`) over `node:worker_threads` that runs the project's maplibre-gl worker bundle in a real worker thread inside an emulated Web Worker scope; the per-project `testfix/` shim directories collapse to `initMaplibre({ workerBundle: require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs') })` in the test file; `initWebGL()` patches `canvas.getContext('webgl2' | 'webgl')`, `initWorkerShim(workerBundlePath)` installs the worker shim directly.",
    ),
    li(
      "feat: more bare globals for maplibre-gl in `initGlobals` — `matchMedia` (its prefersReducedMotion getter probes the bare global; `map.easeTo()`/`flyTo()` call it from Svelte effects, so a missing global threw a ReferenceError mid-flush that aborted the state update and left `{#if map}` children unrendered), `ImageData` (tile pixel decoding), and an own `Document.prototype.body` accessor delegating to the inherited getter (maplibre probes it via getOwnPropertyDescriptor, which finds nothing on happy-dom's prototype chain)",
    ),
    li(
      "feat: relative imports from files living inside the compile cache (collector-transformed test files, compiled components) now resolve back against the original source tree — the cache layout mirrors the source layout (cwd-relative 1:1, `node_modules_processed` → `node_modules`), so a sibling that doesn't exist in the cache maps straight to its real location, with the usual `.ts`/`.js`/`.svelte` extension and `index` candidate probing; previously Node resolved such specifiers against the cache dir, found nothing, and the whole test file failed with ERR_MODULE_NOT_FOUND; Svelte targets compile as usual, and unmappable cache paths (`outside/`-anchored absolute paths) or missing targets fall through to normal resolution",
    ),
    li(
      'feat: additional browser DOM event globals — `ErrorEvent`, `WheelEvent`, `FocusEvent`, `ProgressEvent`, `AnimationEvent`, `TransitionEvent`, `PopStateEvent`, `HashChangeEvent`, `UIEvent` are now defined on `globalThis` in both the re-attach and full-init paths, alongside the existing `MouseEvent`/`KeyboardEvent`/`PointerEvent` et al.',
    ),
    li(
      "feat: more browser globals for DOM-dependent libraries — bare `devicePixelRatio` (maplibre-gl reads it without a `window.` prefix; missing from `globalThis` it was a ReferenceError that aborted Svelte mounts), bare `getComputedStyle` aliased to `window.getComputedStyle` (Svelte out-transitions call the bare global when starting at unmount — previously a ReferenceError that killed the test), and `Animation.cancel()` guarded to match browser behavior: happy-dom throws AbortError when cancelling a finished animation (Svelte transitions call `cancel()` inside `onfinish` to drop the dummy delay animation — the uncaught throw escaped happy-dom's event dispatch and crashed the whole test process); the `animation.finished` promise rejection is also caught so it can't surface as an unhandledRejection that exits the process",
    ),
    li(
      'fix: `importFile` returns `undefined` instead of the namespace object for modules without a default export — side-effect helper files (DOM shims, shared fixtures, locks) previously failed the run with E_EMPTY_SUITE, the collector now skips them',
    ),
    li(
      'fix: svelte event helpers `input` / `change` / `checked` define `value` / `checked` as writable, matching real browser properties — strict-mode handlers (e.g. input transform hooks) that write `currentTarget.value` no longer throw TypeError',
    ),
    li('deps: oxc-parser 0.160.0 → 0.161.0'),
  ]),

  h2({}, '0.3.63'),
  ul([
    li(
      "fix: improve shutdown signal handling for child processes — spawn child detached so it leads its own process group (POSIX), extract signalChildTree() for clean SIGTERM/SIGKILL dispatch, add .unref() to escalation timer so it doesn't keep the process alive after a clean stop",
    ),
    li(
      "fix: prevent event loop starvation during d.ts type checking by running checks sequentially with setImmediate yields instead of Promise.all, bounding signal latency to a single file's check time",
    ),
  ]),

  h2({}, '0.3.62'),
  ul([
    li(
      "fix: cold-cache race in the compile write queue dropped whole test files — a batch `flush()` triggered by a different file's `write()` consumed the pending entry of an in-flight compile, and the following `flushPath()` no-oped while the batch's `mkdir` + write was still in flight; the caller then wrote the `.map` sidecar (no mkdir of its own) and handed the import URL out before the compiled `.js` landed, so `writeAtomic`'s `open()` ENOENTed on the freshly-raced directory, the import of that component failed, and every test file importing it (e.g. a barrel spec) was silently dropped (198 → 185 tests until the cache warmed); `flushPath` now awaits the in-flight batch flush when its entry was consumed, and `writeMapSidecar` mkdirs the parent like `writeCompiledFile` does",
    ),
    li(
      'test: deterministic regression for the `flushPath` contract (batch-consumed entry, pending entry, already-flushed entry) — the batch-consumed case fails 20/20 against the unfixed queue',
    ),
    li(
      'api: `WriteQueue` is exported alongside the `writeQueue` singleton (needed to construct controlled-size queues in tests)',
    ),
  ]),

  h2({}, '0.3.61'),
  ul([li('fix: race condition when compiling svelte files')]),

  h2({}, '0.3.60'),
  ul([li('remove @magic-modules/pre from maybeInjectMagic lib handling')]),

  h2({}, '0.3.59'),
  ul([
    li(
      "fix: circular node_modules svelte barrels (e.g. @systemkollektiv/components) could deadlock the whole run when a re-entry crossed an async boundary (ESM resolve hook) that drops the compile-stack context — the re-entry awaited the in-flight compile's own pending promise forever; the cycle break now also fires from the import chain threaded through resolveAndCompileImport, and any remaining pending wait is bounded (60 s) with a loud warning + cycle-break fallback instead of an infinite hang",
    ),
    li(
      'fix: the async compile stack is now a true stack (entries are removed on completion) instead of an ever-growing visited set that mis-fired for unrelated siblings',
    ),
    li(
      "feat: Vite-style query imports are now explicitly supported in the loader — `?worker&url` / `?url` export the target's file URL as the default export (the worker script is never evaluated, so no `self` dependency and no silent `undefined`), `?worker` exports a factory that fails fast with an actionable error on instantiation, `?raw` / `?inline` export the file contents as a string; unknown query suffixes keep the previous pass-through behavior and query-less specifiers are untouched",
    ),
    li(
      'fix: import-path compiles (components compiled only as dependencies of a mount, and barrel-compiled exports) now persist the canonical content — trailing `sourceMappingURL` comment plus the `.map` sidecar — so V8 coverage remaps them to source instead of reporting 0%; a polluted cache no longer needs a manual wipe to recover',
    ),
    li(
      'fix: island integrity now also validates absolute `file:` import targets inside the compile cache (node_modules_processed mirrors), wiping or moving a dependency mirror while compiled components survived used to leave a permanently broken island (ERR_MODULE_NOT_FOUND on every mount, never re-healed); such islands now recompile and re-heal',
    ),
    li(
      'fix: $app/* detection for the mount page context now runs on the compiled output (raw .svelte source has its imports under `ast.instance`, so source-level AST extraction never matched and `usesApp` was always false) and also matches the shim paths that processImports rewrites `$app/*` to; the `url`/`routeId`/`params`/`data` mount props now actually reach `page` instead of being silently ignored for every component',
    ),
    li(
      "fix: the component test `fn` now runs inside the mounted component's $app context (`mount` returns the `ctx`, `executeTest` wraps the `fn` in `runWithContext`); interactions in the test (clicks, form submits) that re-read $app/state now see the test's url/data instead of falling back to the default context mid-render",
    ),
    li(
      'test: `MapListLocation`-class regression coverage lives in downstream projects (maplibre `?worker&url` graph + @systemkollektiv barrel); regression test for page context props surviving interaction (PageDataTest); self-test suite green (2941 tests)',
    ),
  ]),

  h2({}, '0.3.58'),
  ul([
    li(
      'fix: the ESM loader now serves `.svelte.js` files from the compile cache verbatim instead of re-transpiling them — the re-transpiled in-memory source was longer than the on-disk file, so V8 coverage offsets remapped against the on-disk source map produced phantom uncovered statements/branches/functions (some past EOF), capping branch coverage of Svelte projects at ~94% no matter how many tests were added',
    ),
    li(
      'test: regression for verbatim serving of cache `.svelte.js` files (plus transpilation of `.svelte.js` files outside the cache, which is unchanged)',
    ),
    li(
      'perf: the auto worker pool is capped at 4 workers by default and adapts to system load (halves between 1× and 2× the core count, drops to 1 above that; `MAGIC_TEST_ADAPTIVE=0` or CI disables it) — a test run no longer saturates a 16-core machine',
    ),
    li(
      "feat: `--nice` / `MAGIC_TEST_NICE` (default 10): on macOS/Linux the run is wrapped in `nice` when the machine is busy at spawn (1-min load average above half the cores) so the user's own work stays responsive; on an idle machine the suite runs at full speed; `--nice 0` / `MAGIC_TEST_NICE=0` disables throttling",
    ),
    li(
      'fix: on a busy machine at spawn the wall-clock budgets are bumped — per-file discovery/import 30 s → 120 s, per-test 30 s → 300 s, worker round-trip backstop 120 s → 600 s — a starved run is slow, not hung; explicit `MAGIC_TEST_DISCOVERY_TIMEOUT` / `MAGIC_TEST_TIMEOUT` / `--timeout` / `MAGIC_TEST_WORKER_TIMEOUT_MS` still win',
    ),
    li(
      'fix: the getTestTimeout tests no longer leak their MAGIC_TEST_TIMEOUT mutation into the ambient process env — a leaked delete downgraded every later test in the process to the stock 30 s default',
    ),
    li(
      'test: worker-pool, E2E-child and DDL-watchdog deadlines now scale with the load, so the suite stays green on a busy machine (tight contracts unchanged on an idle one)',
    ),
    li(
      'perf: components are no longer recompiled on every mount — compileSvelteWithWrite checks the persistent compile cache first (mtime+size fast path, hash authoritative), so an unchanged .svelte file costs a stat instead of a full compile + file write + manifest rewrite; set MAGIC_TEST_COMPILE_CACHE=0 to restore the old always-recompile behavior',
    ),
    li(
      "fix: the compile-cache manifest is updated under a cross-process file lock with a fresh disk read inside the lock — concurrent workers could previously clobber each other's entries, silently losing cache entries (phantom misses and duplicate compiles)",
    ),
    li(
      'fix: a cached compile is only served when the source hash still matches (hash cache entries are stat-validated, so a rewritten file within one mtime tick is detected) and when its compiled relative imports still exist — deleted sibling components no longer leave stale imports behind',
    ),
    li(
      'fix: the compile cache is invalidated when the installed svelte version changes; sources outside the project root (pnpm store, monorepo siblings, /tmp fixtures) are cached under outside/ in the cache directory instead of being scattered into the project tree',
    ),
    li(
      'perf: TypeScript transpilation (.ts / .svelte.ts / .mjs) is cached persistently by content hash — a warm run transpiles nothing that a previous run already transpiled',
    ),
    li(
      'perf: vite/tsconfig alias resolution is cached per project root (revalidated with 2-3 stat calls per resolve) — removes multi-second tail latency from suite startup on projects with many aliased imports',
    ),
    li(
      'perf: happy-dom is loaded lazily and the svelte rune-detection parse is skipped for components without $state( / $derived( call sites',
    ),
    li(
      'fix: sharding configuration is no longer exported to the process environment — child processes spawned by tests could inherit a sharded view of the suite',
    ),
    li(
      'test: self-tests for the persistent manifest (hit/miss, invalidation, stale sweep, outside/ anchoring), cache-aware compile (no rewrite on hit, css parity, stale-island healing, kill switch), transpile cache, and the alias cache lifecycle',
    ),
    li(
      'test: sveltekit navigation tests capture the URL into component state after pushState (instead of reading the page proxy at render time, which the global flush queue could evaluate under a foreign context) and run sequentially with a context reset between tests',
    ),
  ]),
  h2({}, '0.3.57'),
  ul([
    li(
      '@magic/deep mutated the values passed to is.deep.equal, leading to irregular test results in narrow edge cases',
    ),
    li('update dependencies'),
  ]),
  h2({}, '0.3.56'),
  ul([
    li(
      'fix: rare DDL watchdog flake ("waiting: false") — `globalThis.__DDL` (the 5s-watchdog singleton held by test/lib/svelte/compile/ddl.ts) is now in the isolation skipProps list, so a sibling isolated test\'s snapshot/restore cycle can no longer delete it mid-test',
    ),
    li(
      'fix: snapshot/restore no longer deep-clones `WebAssembly`, `Intl`, `Atomics`, `customElements`, or the shared happy-dom window — deep cloning turned them into broken shells (`WebAssembly.Module is not a constructor`, dead `WeakRef`s inside a cloned window) that restore installed over the real globals',
    ),
    li(
      'fix: localStorage/sessionStorage are captured as entries and re-populated into the LIVE storage on restore instead of being replaced by a clone whose private state is empty',
    ),
    li(
      "fix: worker postMessage payloads are sanitized recursively (functions nested in a test's result/expect become their source string) — a single unclonable value previously threw DataCloneError and killed the worker mid-batch, losing every remaining test of the file",
    ),
    li(
      'fix: the globals detector no longer false-positives on global names inside string/template literals, comments, or as identifier substrings (`globalStartTime`, `windowWidth`, `subprocess.`) — fewer suites routed to unnecessary workers',
    ),
    li(
      'test: deterministic regression for the __DDL restore race, storage restore, skipProps additions, and payload sanitization',
    ),
    li(
      'feat: `--exclude` / `-e` now also applies to the auto-generated .d.ts type tests — excluded dirs and files are not collected or checked',
    ),
    li('feat: .d.ts tests now use types declarations from tsconfig.json of the tested repository'),
  ]),
  h2({}, '0.3.55'),
  ul([
    li(
      'importing virtual: modules does not crash the test suite, instead an empty module is returned, better than nothing...',
    ),
  ]),
  h2({}, '0.3.54'),
  ul([li('update dependencies')]),
  h2({}, '0.3.53'),
  ul([
    li(
      'feat: local c8 replacement — v8 coverage reader with source-map remapping and istanbul text report',
    ),
    li('feat: coverage stats + summary output, results-file handoff between processes'),
    li('feat: drop c8 dependency, test:native now uses `t --native`'),
    li(
      'feat: local coverage via NODE_V8_COVERAGE, add `--native` flag, summary printed after coverage',
    ),
    li('feat: cover stats summary, coverage table, results file output'),
    li('chore: replace functions with const declarations'),
    li('.gitignore: ignore /coverage and /.plans only in top dir'),
    li('update dist'),
  ]),
  h2({}, '0.3.52'),
  ul([
    li(
      "feat: default worker reuse on — a file's isolated tests now run sequentially in one shared worker by default (faster, ~22 s → ~15 s wall time on a 159-test SvelteKit suite). Set `MAGIC_TEST_WORKER_REUSE=0` to force one fresh worker per test (full per-test isolation).",
    ),
    li('fix: remove run-tests.sh'),
    li('test: silence console.log for info message test'),
    li('fix: replace canvas with @napi-rs/canvas'),
    li('update dependencies, formatting and linting uses ox toolchain now.'),
    li('fix: stop watchdog from pinning test process (f33b2aac)'),
    li(
      'bin/lib/registerLoader: avoid deprecated version of mod.register, better error handling (a88b264b)',
    ),
    li(
      'src/bin: fix CLI execution checks, use `fs.realpathSync` instead of `urlToFilePath` (cb06d19b)',
    ),
    li('feat: type-check .d.ts files in every test run (204d331a)'),
    li('add overrides for glob and minimatch (1a556be4)'),
    li('pkg, oxlint.config.ts: use @magic/lint, update dependencies (d04b2671)'),
    li('src/run.ts: export `getShardForTest` for testing (918dc0aa)'),
    li('remove magic-string dependency, comes from svelte (7823d6ca)'),
  ]),
  h2({}, '0.3.51'),
  ul([
    li(
      'feat: changed usage of `--production` / `-p` flag — reads prod mode from CLI arg instead of `NODE_ENV`, sets `MAGIC_TEST_ENV`; SvelteKit dev/prod sentinels read `MAGIC_TEST_ENV` instead of `NODE_ENV`',
    ),
    li(
      'feat: synthesize `$app/env/private` and `$app/env/public` from `src/env.ts` — parses top-level `defineEnvVars` keys from `src/env.ts` (cached per project root), emits temp module files exporting `process.env.<var>` at module-evaluation time',
    ),
    li(
      'feat: support remote module URLs and raw string Vite defines — materialize remote `http/https` modules as local cached files; rewrite relative specifiers in remote sources to absolute URLs; keep `http/https` alias targets verbatim; parse Vite define values as JSON when possible, keep raw strings otherwise',
    ),
    li('deps: update dependencies'),
    li('chore: switch from ESLint to Oxlint'),
    li(
      'fix: replace `@typescript-eslint/parser` with `oxc-parser` for static source analysis (import/export extraction, module-state mutation checks, Svelte rune & compiled-output detection). `oxc-parser` is the same parser oxlint is built on, ~3× faster than the previous one.',
    ),
    li('chore: update tsconfig for VS Code linting of @types/node types'),
    li('chore: remove Travis CI and AppVeyor configs'),
    li('docs: add `MAGIC-TEST-SKILL.md` and reference it in README.md'),
  ]),
  h2({}, '0.3.50'),
  ul([
    li('feat: add -s, --slow, --timing flag to get slow test information'),
    li('feat: `has.not` — negated versions of every `has.*` check: `has.not.property`,'),
    li('feat: `has.at(index, checks[])` — an array of checks now passes only when'),
  ]),
  h2({}, '0.3.49'),
  ul([li('fix: prevent maximum call stack size exceeded in collectComponentPaths')]),
  h2({}, '0.3.48'),
  ul([
    li('perf: component import graphs — per-process memoization of resolved import'),
    li('perf: barrel wrappers are now persistent. `compileBarrel` writes the'),
    li('perf: `compileSvelteWithWrite` (the warmup path) records its output in the'),
    li('perf/robustness: compile-cache writes are atomic (temp + rename), the'),
    li('feat: prewarm component graphs before test workers start — a small pool of'),
    li("feat: `MAGIC_TEST_WORKER_REUSE=1` — run a file's isolated tests"),
    li('fix: svelte-only barrel generation — the per-export compile raced a 30 s'),
  ]),
  h2({}, '0.3.47'),
  ul([
    li('fix: coverage attribution for .ts/.svelte modules — removed the per-module'),
    li('fix: component tests can now mount components with side-effect asset'),
    li('fix: compiled output for sources outside the project (e.g. file:-symlinked'),
    li('test: regression tests for processImports side-effect handling'),
  ]),
  h2({}, '0.3.45'),
  ul([li('better handling of _unknown_ string in svelte components'), li('update dependencies')]),
  h2({}, '0.3.44'),
  ul([
    li(
      'add sveltekit server store support, allowing sveltekit apps to test server side code paths',
    ),
  ]),
  h2({}, '0.3.43'),
  ul([
    li('feat: support context factory function in mount() with target/props'),
    li('fix(tsLoader): resolve bare package specifiers from CACHE_DIR against real node_modules'),
    li('feat: add MAGIC_TEST_VERBOSE_ERRORS for detailed import/runtime diagnostics'),
    li('fix: initialize DOM globals before importing test files (main process and workers)'),
    li('fix: stop mutating shared ESM failure errors in import error messages'),
  ]),
  h2({}, '0.3.42'),
  ul([
    li('src/run/lib/prepareTest: add componentContext to returned args'),
    li('remove unused componentContext args'),
    li('test: fix expected values for Derived and Input'),
    li('perf: pre-compile svelte components before test run'),
    li(
      'perf: cache resolveSvelteOnlyExports results on disk (keyed by content hash) to skip per-file AST parse during test collection on warm runs',
    ),
    li('perf: increase component pre-compile concurrency from 2 to 6'),
    li('feat: support context option for component tests'),
    li('fix: resolve bare svelte imports to client runtime in ts loader'),
    li(
      'tsconfig: remove allowSyntheticDefaultImports and allowImportingTsExtensions, add types/node',
    ),
    li(
      'remove TestComponent.svelte from testFixtures/barrelFixtures, is in testFixtures/components',
    ),
    li('format'),
  ]),
  h2({}, '0.3.41'),
  ul([
    li('svelte component coverage fully fixed, 0.3.40 was using the wrong paths'),
    li('move test/.fixtures to src/lib/svelte/testFixtures to make them exposed to c8 coverage'),
  ]),

  h2({}, '0.3.40'),
  ul([li('fix svelte component coverage by pointing sourcemaps back to .svelte components')]),

  h2({}, '0.3.39'),
  ul([li('change c8 to use --all flag'), li('change c8 to not include dist by default')]),

  h2({}, '0.3.38'),
  ul([
    li(
      'fix imports of svelte components, they only have a default export. resolveSvelteExports now handles this correctly.',
    ),
    li('update dependencies'),
  ]),

  h2({}, '0.3.37'),
  ul([li('svelte mount now correctly resolves # imports map from package.json')]),

  h2({}, '0.3.36'),
  ul([li('fix: add null guards for TypeScript strict mode in getSvelteExports tests')]),

  h2({}, '0.3.35'),
  ul([
    li('works with sveltekit ^3.0.0'),
    li('feat: add package.json imports support and module resolution (feat)'),
    li('feat: add svelte shims: $app/env added, also resolves as $app/environment'),
    li('move test fixtures to test/.fixtures'),
    li('chore: update dependencies'),
  ]),

  h2({}, '0.3.34'),
  p('has subfunctions now allow either predicate functions OR literal values to be checked'),

  h2({}, '0.3.33'),
  ul([li('update dependencies')]),

  h2({}, '0.3.32'),
  ul([li('make svelte optional again')]),

  h2({}, '0.3.31'),
  ul([
    li('feat: add deadlock detection system (ddl)'),
    li('feat: integrate ddl into cache, compile, and import pipeline'),
    li('feat: integrate ddl into resolve and package export pipeline'),
    li('feat: add loader init, warmup, and $app resolution'),
    li('feat: add addEventListener/removeEventListener to globals'),
    li('fix(svelte): remove console.error from pathUtils'),
    li('fix: add null guard and directory fallback in pathUtils'),
    li('fix: update registerLoader usage'),
    li('fix: remove REGISTERED message from tsLoader'),
    li('fix: fix tsc and eslint errors'),
  ]),

  h2({}, '0.3.30'),
  ul([
    li(
      'fix(svelte): resolve $app imports to shims instead of @sveltejs/kit runtime (fixes ERR_MODULE_NOT_FOUND in tests)',
    ),
    li(
      'fix(svelte): skip non-default exports from .svelte files in barrel compilation (TypeScript types erased at runtime)',
    ),
    li('fix(vite): inject $app alias into vite aliases for resolveAlias fallback'),
    li('style(svelte): use @magic/fs instead of node:fs for consistency'),
    li('fix(c8): correctly order argv for c8 runs.'),
  ]),

  h2({}, '0.3.29'),
  ul([
    li(
      'feat(svelte): extract pathUtils with shared path resolution helpers (resolveFilePath, EXTENSION_CANDIDATES, FALLBACK_CANDIDATES, isSkipPattern)',
    ),
    li('feat(svelte): extract fileWriter module for compiled file output with source map support'),
    li(
      "feat(svelte): add resolveNodeModulesRelativeImportsPreprocessor for fixing '..' imports in node_modules",
    ),
    li('feat(cache): add dedup function for concurrent promise deduplication'),
    li(
      'refactor(svelte): extract loadViteConfig to shared module, consolidate getViteDefine and loadViteDefine',
    ),
    li('refactor(svelte): remove resolveViteAlias, consolidate into resolveAlias'),
    li(
      'refactor(svelte): use visitor pattern in resolveSvelteOnlyExports (traverseExports + ExportVisitor)',
    ),
    li('refactor(svelte): use pathUtils in resolvePackageExport, fix .mjs resolution'),
    li(
      'refactor(svelte): update tsLoader to use resolveAlias with includeShims and extractImportsSync',
    ),
    li(
      'refactor(svelte): use shared helpers across compile modules (getTempFilePath, fileWriter, processImports)',
    ),
    li('fix(svelte): add includeShims option to resolveAlias for bare imports'),
    li(
      'fix(vite): vite defines now correctly set in globalThis, by calling JSON.parse during assign.',
    ),
  ]),

  h2({}, '0.3.28'),
  ul([
    li('fix: $lib/types.js -> the .js gets removed before appending the correct extension'),
    li('regression fix: version spec check now correctly errors with expected type again.'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.27'),
  ul([
    li('fix: exclude .d.ts files from test discovery (passed .ts filter, caused import failures)'),
    li('fix: always exclude .d.ts from c8 coverage (user --exclude can no longer remove it)'),
    li('refactor: restructure c8 exclude logic in t.ts'),
    li('chore: move changelog from README.md to CHANGELOG.md (650 lines extracted)'),
  ]),

  h2({}, '0.3.26'),
  ul([li('add customElements to happy-dom globals')]),

  h2({}, '0.3.25'),
  ul([
    li('fix: use @magic/types for more type comparisons'),
    li('feat: make expect accept an array of typechecks'),
    li('test: make more files testable by extracting pure functions'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.24'),
  ul([
    li('feat: show total time including test discovery overhead'),
    li('feat: add progress tracking for test discovery'),
    li('feat: add DISCOVERY_TIMEOUT env var to control test discovery timeout (default: 30s)'),
    li('perf: cache getViteDefine results'),
  ]),

  h2({}, '0.3.23'),
  ul([
    li(
      '0.3.22 caused tests to fail because viteconfig was not loaded correctly and lead to recursive imports',
    ),
  ]),

  h2({}, '0.3.22'),
  ul([
    li('feat: make restoreProperties method public on Isolation class'),
    li('fix: move BigInt check before other type checks in makeSafeClone'),
    li('refactor: use pathToFileURL for ESM config imports'),
    li('refactor: use wrapTest helper consistently in suite'),
    li('refactor: simplify suiteHasBeforeAllOrAfterAll condition'),
    li('refactor: extract hasFixedPort helper in isolationChecks'),
    li('refactor: extract restoreProperties helper'),
    li('refactor: deduplicate evaluateWorkerResult by re-exporting evaluateTestResult'),
    li('refactor: use CACHE_DIR constant for test temp files'),
    li('refactor: use dynamic imports instead of manual config parsing'),
    li('refactor(http): extract makeRequest helper to deduplicate get/post'),
    li('refactor(mount): handle Svelte 5 snippets properly'),
    li('test: fix test type errors for HTMLElement click function'),
    li('test: update fixtures for improved test harness'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.21'),
  ul([
    li('various build performance improvements, especially for svelte components'),
    li('add timing traces with MAGIC_TEST_TRACE env var and --trace CLI flag'),
    li('add promise-based caching via CacheManager'),
    li('consolidate worker pool into single source'),
    li('centralize caching in CacheManager at tsLoader level'),
    li('increase default test timeout to 30s'),
    li('fixed tsLoader .ts file handling'),
    li('add more tests for @magic/test itself'),
    li('implement persistent disk cache in node_modules/.magic-test-cache'),
    li('parallelize import resolution, barrel exports, and fs.exists checks'),
    li('cache fs.exists results, processImports results, and resolveViteAlias results'),
    li('skip writing unchanged files during compilation'),
    li('consolidate caches into single pendingPromises map'),
    li('add more tests for @magic/test itself'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.20'),
  ul([li('prevent double-compilation of svelte components'), li('update dependencies')]),

  h2({}, '0.3.19'),
  ul([li('svelte edge cases'), li('custom test defines for globals')]),

  h2({}, '0.3.18'),
  ul([
    li('better resolution for imported dependencies in tests'),
    li('especially <script> tags in svelte components that export functions/variables'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.17'),
  ul([li('better test discovery, had edge cases where tests were not found')]),

  h2({}, '0.3.16'),
  ul([
    li('better kill handling for workers and child_process'),
    li('README fixes'),
    li('remove @systemkollektiv devDependencies, those packages are private for now'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.15'),
  ul([li('fix import of .svelte.js/.ts files if js/ts extension is omitted')]),

  h2({}, '0.3.14'),
  ul([li('fireEvent function now correctly handles various addEventListener event types')]),

  h2({}, '0.3.13'),
  ul([li('update dependencies')]),

  h2({}, '0.3.12'),
  ul([li('make svelte optional for consumers'), li('update dependencies')]),

  h2({}, '0.3.11'),
  ul([
    li('performance improvements, better checks if tests need to be isolated'),
    li('fix timing issues in isolation code'),
    li('replace regex code checks with ast checks'),
    li('add `has` functionality for object checks'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.10'),
  ul([
    li('fix more edge cases in svelte compilation steps'),
    li('add .css import support'),
    li('update dependencies'),
  ]),

  h2({}, '0.3.9'),
  ul([li('fix imports of test/index.(mjs|ts|js) files')]),

  h2({}, '0.3.8'),
  ul([
    li('add --workers flag to control max parallel workers (default: auto-detect CPU count)'),
    li('canvas polyfill works properly in happy-dom environment'),
    li('svelte: resolve svelte-only package exports'),
    li('svelte: fix import chain handling for components'),
    li('version: check if Lib is missing exports'),
    li('worker isolation: beforeAll and afterAll run in workers directly'),
    li('before fields in tests get awaited if they return a raw promise'),
  ]),

  h2({}, '0.3.7'),
  ul([
    li(
      'advanced worker isolation, executing minimum number of needed workers for tests. lots of internal changes to achieve this.',
    ),
  ]),

  h2({}, '0.3.6'),
  p('broken - tried implementing better isolation'),

  h2({}, '0.3.5'),
  ul([li('better tsLoader resolve mechanism')]),

  h2({}, '0.3.4'),
  ul([li('also run registerLoader in workers')]),

  h2({}, '0.3.3'),
  ul([li('replace all import .ts with .js'), li('some test output fixes')]),

  h2({}, '0.3.2'),
  p('broken: some .ts references for worker.ts and unit.ts'),
  ul([li('publish dist dir with .js files for consumers.')]),

  h2({}, '0.3.1'),
  p('broken, dist dir missing'),

  h2({}, '0.3.0'),
  p('broken. node can not strip types in node_modules...'),
  ul([
    li('added html support (using happy-dom, experimental!)'),
    li('added svelte support (experimental!)'),
    li('various improvements to test logic and structure of internal lib'),
    li('more tests.'),
  ]),

  h2({}, '0.2.30'),
  ul([
    li('allow tests to be written using typescript, .ts files can be test files now.'),
    li('add some internal tests'),
    li('update dependencies'),
  ]),

  h2({}, '0.2.29'),
  ul([li('tryCatch: pass on empty args'), li('update dependencies')]),

  h2({}, '0.2.28'),
  ul([
    li(
      'use node:module register function for loader, allowing use of the --import flag instead of soon deprecated --loader.',
    ),
  ]),

  h2({}, '0.2.27'),
  ul([
    li('allow resolving .js files as .ts files, this mimics typescript .js file resolver'),
    li('update @types/node'),
  ]),

  h2({}, '0.2.26'),
  ul([li('update dependencies')]),

  h2({}, '0.2.25'),
  ul([li('update dependencies')]),

  h2({}, '0.2.24'),
  ul([li('fix @magic/core tests on windows.')]),

  h2({}, '0.2.23'),
  ul([li('readd npm run prepublishOnly task'), li('update dependencies')]),

  h2({}, '0.2.22'),
  ul([
    li('add comprehensive typescript types'),
    li('rework some functionality to be typesafe and typeguarded'),
    li('update dependencies'),
  ]),

  h2({}, '0.2.21'),
  ul([li('update dependencies')]),

  h2({}, '0.2.20'),
  ul([li('update dependencies')]),

  h2({}, '0.2.19'),
  ul([
    li('update dependencies'),
    li('add unused http.post. probably should replace http with fetch...'),
  ]),

  h2({}, '0.2.18'),
  ul([
    li('add missing fs.statfs, fs.statfsSync and fs.promises.constants to test/spec'),
    li('update dependencies'),
  ]),

  h2({}, '0.2.17'),
  ul([
    li('remove calls and coveralls-next, c8 takes care of coverage.'),
    li('update dependencies'),
  ]),

  h2({}, '0.2.16'),
  ul([li('update dependencies')]),

  h2({}, '0.2.15'),
  ul([
    li('update dependencies'),
    li('percentage outputs print nicer numbers'),
    li('added http export that allows http requests in tests. only supports get requests for now.'),
  ]),

  h2({}, '0.2.14'),
  ul([li('update dependencies')]),

  h2({}, '0.2.13'),
  ul([li('update dependencies')]),

  h2({}, '0.2.12'),
  ul([li('update dependencies')]),

  h2({}, '0.2.11'),
  ul([li('update dependencies')]),

  h2({}, '0.2.10'),
  ul([li('@magic/test can now test @magic/core again')]),

  h2({}, '0.2.9'),
  ul([li('update dependencies')]),

  h2({}, '0.2.8'),
  ul([li('update dependencies')]),

  h2({}, '0.2.7'),
  ul([li('update dependencies'), li('replace coveralls with coveralls-next')]),

  h2({}, '0.2.6'),
  ul([li('update dependencies')]),

  h2({}, '0.2.5'),
  ul([li('update dependencies'), li('@magic/core is a dev dependency now.')]),

  h2({}, '0.2.4'),
  ul([
    li(
      "lib/version: spec can have objects defined with ['obj', false], which will test the parent to be an object, but does not test the key/value pairs in the object.",
    ),
    li(
      'maybeInjectMagic: made magic injection more robust and much faster if magic is not being used.',
    ),
    li('t -p now does not show the coverage information'),
  ]),

  h2({}, '0.2.3'),
  ul([li('update dependencies')]),

  h2({}, '0.2.2'),
  ul([
    li(
      'spec values can be functions, allowing arbitrary equality testing to be executed by @magic/test.version',
    ),
  ]),

  h2({}, '0.2.1'),
  ul([
    li('internal restructuring'),
    li('tests now output their run duration'),
    li('add @magic/error dependency and export it from index'),
    li('index.js files have the same functionality as index.js files'),
    li('update dependencies'),
  ]),

  h2({}, '0.2.0'),
  ul([li('update dependencies'), li('version now tests spec and lib in a single run.')]),

  h2({}, '0.1.77'),
  ul([li('update dependencies')]),

  h2({}, '0.1.76'),
  ul([li('update dependencies')]),

  h2({}, '0.1.75'),
  ul([li('update dependencies')]),

  h2({}, '0.1.74'),
  ul([li('update dependencies')]),

  h2({}, '0.1.73'),
  ul([li('update dependencies')]),

  h2({}, '0.1.72'),
  ul([li('update @magic/types and intermediate deps to avoid circular dependency')]),

  h2({}, '0.1.71'),
  ul([li('update dependencies')]),

  h2({}, '0.1.70'),
  ul([li('update dependencies')]),

  h2({}, '0.1.69'),
  ul([li('import of magic config should work on windows')]),

  h2({}, '0.1.68'),
  ul([li('update @magic/core to fix tests if magic.js does not exist')]),

  h2({}, '0.1.67'),
  ul([li('silence errors if magic.js does not exist')]),

  h2({}, '0.1.66'),
  ul([li('better handling if magic is not in use')]),

  h2({}, '0.1.65'),
  ul([
    li('update dependencies'),
    li('testing of @magic-modules is now built in.'),
    li(
      'if @magic/core is installed, the tests will "just work" and return html for @magic-modules',
    ),
  ]),

  h2({}, '0.1.64'),
  ul([li('update dependencies (@magic/fs)')]),

  h2({}, '0.1.63'),
  ul([li('update dependencies (c8)')]),

  h2({}, '0.1.62'),
  ul([
    li('add html flag to tests, now @magic-modules can be tested \\o/'),
    li('update dependencies'),
  ]),

  h2({}, '0.1.61'),
  ul([li('update dependencies')]),

  h2({}, '0.1.60'),
  ul([li('bump required node version to 14.15.4'), li('update dependencies')]),

  h2({}, '0.1.59'),
  ul([li('update dependencies')]),

  h2({}, '0.1.58'),
  ul([li('update dependencies')]),

  h2({}, '0.1.57'),
  ul([li('update dependencies')]),

  h2({}, '0.1.56'),
  ul([li('update dependencies')]),

  h2({}, '0.1.55'),
  ul([li('update dependencies')]),

  h2({}, '0.1.54'),
  ul([li('update dependencies')]),

  h2({}, '0.1.53'),
  ul([li('update dependencies')]),

  h2({}, '0.1.52'),
  ul([li('update dependencies'), li('remove hyperapp from exports.')]),

  h2({}, '0.1.51'),
  ul([li('update dependencies')]),

  h2({}, '0.1.50'),
  ul([li('remove @magic/css export'), li('update c8')]),

  h2({}, '0.1.49'),
  ul([li('update @magic/css')]),

  h2({}, '0.1.48'),
  ul([li('bump required node version to 14.2.0'), li('update dependencies')]),

  h2({}, '0.1.47'),
  ul([li('update c8, yargs-parser')]),

  h2({}, '0.1.46'),
  ul([li('update @magic/css')]),

  h2({}, '0.1.45'),
  ul([li('security fix: update dependencies, yargs-parser.')]),

  h2({}, '0.1.44'),
  ul([li('update dependencies')]),

  h2({}, '0.1.43'),
  ul([li('update dependencies')]),

  h2({}, '0.1.42'),
  ul([li('update dependencies')]),

  h2({}, '0.1.41'),
  ul([li('update dependencies')]),

  h2({}, '0.1.40'),
  ul([li('update dependencies')]),

  h2({}, '0.1.39'),
  ul([li('update coveralls, fix minimist issue above.')]),

  h2({}, '0.1.38'),
  ul([li('update dependencies, minimist sec issue.')]),

  h2({}, '0.1.37'),
  ul([li('fix: arguments for both node and c8 tests work. broken in 0.1.36')]),

  h2({}, '0.1.36'),
  ul([li('c8: --exclude, --include and --all get applied correctly.')]),

  h2({}, '0.1.35'),
  ul([li('fix: c8 errored if coverage dir did not exist'), li('update dependencies')]),

  h2({}, '0.1.34'),
  ul([li('fix: c8 needs "report" command now')]),

  h2({}, '0.1.33'),
  ul([li('update exported dependencies')]),

  h2({}, '0.1.32'),
  ul([
    li('tests now work on windows \\o/'),
    li('uncaught errors will cause tests to fail with process.exit(1)'),
  ]),

  h2({}, '0.1.31'),
  ul([li('update dependencies')]),

  h2({}, '0.1.30'),
  ul([li('export @magic/fs')]),

  h2({}, '0.1.29'),
  ul([li('help text can show up when --help is used')]),

  h2({}, '0.1.28'),
  ul([li('package: engineStrict: true'), li('update cli: missing @magic/cases dependency')]),

  h2({}, '0.1.27'),
  ul([li('remove prettier from deps')]),

  h2({}, '0.1.26'),
  ul([li('remove commonjs support. node 13+ required. awesome.')]),

  h2({}, '0.1.25'),
  ul([
    li('currying now throws errors instead of returning them.'),
    li('update @magic/css'),
    li('update @magic/types which now uses @magic/deep for is.deep.eq and is.deep.diff'),
  ]),

  h2({}, '0.1.24'),
  ul([li('update @magic/css'), li('update c8')]),

  h2({}, '0.1.23'),
  ul([li('update @magic dependencies to use npm packages instead of github')]),

  h2({}, '0.1.22'),
  ul([li('update dependencies')]),

  h2({}, '0.1.21'),
  ul([li('update @magic/cli to allow default args')]),

  h2({}, '0.1.20'),
  ul([li('update broken dependencies')]),

  h2({}, '0.1.19'),
  ul([li('update dependencies')]),

  h2({}, '0.1.18'),
  ul([li('update dependencies'), li('require node 12.13.0')]),

  h2({}, '0.1.17'),
  ul([li('add node 13 json support for coverage reports.')]),

  h2({}, '0.1.16'),
  ul([li('update @magic/cli for node 13 support.')]),

  h2({}, '0.1.15'),
  ul([li('update dependencies')]),

  h2({}, '0.1.14'),
  ul([li('windows support now supports index.js files that provide test structure')]),

  h2({}, '0.1.13'),
  ul([li('windows support is back')]),

  h2({}, '0.1.12'),
  ul([li('update dependencies')]),

  h2({}, '0.1.11'),
  ul([li('update prettier, coveralls'), li('add and export @magic/css to test css validity')]),

  h2({}, '0.1.10'),
  ul([li('node 12.4.0 does not use --experimental-json-modules flag. removed it in 12.4+.')]),

  h2({}, '0.1.9'),
  ul([
    li('test/beforeAll.js gets loaded separately if it exists and executed before all tests'),
    li('test/afterAll.js gets loaded separately if it exists and executed after all tests'),
    li(
      'if the function exported from test/beforeAll.js returns another function, this returned function will also be executed after all tests',
    ),
    li('export hyperapp beta 18'),
  ]),

  h2({}, '0.1.8'),
  ul([li('update @magic/cli')]),

  h2({}, '0.1.7'),
  ul([li('readded calls npm run script'), li('updated c8')]),

  h2({}, '0.1.6'),
  ul([
    li('update this readme and html docs.'),
    li('tests should always process.exit(1) if they errored.'),
  ]),

  h2({}, '0.1.5'),
  ul([li('use ecmascript version of @magic/deep')]),

  h2({}, '0.1.4'),
  ul([li('npm run scripts of @magic/test itself can be run on windows.')]),

  h2({}, '0.1.3'),
  ul([li('cli now works everywhere')]),

  h2({}, '0.1.2'),
  ul([li('cli now works on windows again (actually, this version is broken on all platforms.)')]),

  h2({}, '0.1.1'),
  ul([li('rework of bin scripts and update dependencies to esmodules')]),

  h2({}, '0.1.0'),
  ul([li('use esmodules instead of commonjs.')]),
]

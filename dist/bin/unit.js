#!/usr/bin/env node
// Register TypeScript loader before other imports
import './lib/registerLoader.js';
import { fileURLToPath } from 'node:url';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { sweepStaleManifest } from '../lib/caches/persistentCache.js';
import { releaseDomHandles } from '../lib/dom/globals.js';
import { writeDtsCoverageResults } from '../lib/dts/coverageResults.js';
import { buildDtsTestSuites } from '../lib/dts/index.js';
import { env } from '../lib/env.js';
import { getFNS } from '../lib/getFNS.js';
import { beginOutputCapture, endOutputCapture, runCaptured } from '../lib/outputCapture.js';
import { describeSystem, shouldDescribeSystem } from '../lib/system/index.js';
import { teardownWorkers } from '../lib/teardown.js';
import { markPhase, printPhases } from '../lib/trace/phases.js';
import { run, abort } from '../run.js';
import { collectRecursive, maybeInjectMagic, readTestPaths, resetVisitedDirs } from './lib/index.js';
import { prewarmComponentGraphs } from './lib/prewarmComponents.js';
// Create globalStartTime BEFORE anything else for accurate total timing
const globalStartTime = log.hrtime();
export const getShardConfig = () => {
    const rawShards = process.env.MAGIC_TEST_SHARDING_SHARDS;
    const rawShardId = process.env.MAGIC_TEST_SHARDING_ID;
    const rawWorkers = process.env.MAGIC_TEST_WORKERS;
    // Consume the sharding IPC vars: the t.ts CLI sets them for this unit.js
    // child, and nothing in this process reads them again (run() receives the
    // values as options). Leaving them in the environment would leak them into
    // grandchild processes — e.g. fixture `t` runs spawned by self-spawning
    // tests — which would shard their own suites and break their output.
    delete process.env.MAGIC_TEST_SHARDING_SHARDS;
    delete process.env.MAGIC_TEST_SHARDING_ID;
    const shards = Math.max(1, parseInt(rawShards || '1', 10)) || 1;
    const shardId = Math.max(0, parseInt(rawShardId || '0', 10)) || 0;
    const workers = rawWorkers ? Math.max(1, parseInt(rawWorkers, 10)) : undefined;
    if (rawShards && isNaN(parseInt(rawShards, 10))) {
        log.warn(`Invalid MAGIC_TEST_SHARDING_SHARDS: ${rawShards}, using default: 1`);
    }
    if (rawShardId && isNaN(parseInt(rawShardId, 10))) {
        log.warn(`Invalid MAGIC_TEST_SHARDING_ID: ${rawShardId}, using default: 0`);
    }
    return { shards, shardId, workers };
};
/**
 * Parse MAGIC_TEST_EXCLUDE (JSON array of CLI --exclude patterns) set by the
 * t.ts CLI. Used to exclude declaration files from the auto-generated .d.ts
 * type-check suites. Invalid/absent values yield an empty list.
 */
export const getDtsExcludes = () => {
    const raw = process.env.MAGIC_TEST_EXCLUDE;
    if (!raw) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        return is.array(parsed) ? parsed.map(String) : [];
    }
    catch {
        log.warn(`Invalid MAGIC_TEST_EXCLUDE, ignoring: ${raw}`);
        return [];
    }
};
/**
 * Parse MAGIC_TEST_PATHS (JSON array of CLI --filter paths) set by the t.ts
 * CLI. When non-empty, test collection is restricted to these files/dirs.
 * Invalid/absent values yield an empty list (full-suite behavior).
 */
export const getTestPaths = () => {
    const raw = process.env.MAGIC_TEST_PATHS;
    if (!raw) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        return is.array(parsed) ? parsed.map(String) : [];
    }
    catch {
        log.warn(`Invalid MAGIC_TEST_PATHS, ignoring: ${raw}`);
        return [];
    }
};
/**
 * Collection must not fail quietly: a run that drops test files reports a green
 * suite covering a fraction of the code — and publishes the package anyway.
 * Print everything needed to debug the drop, then exit 1 before any test runs.
 */
const failCollection = (errors) => {
    console.error(`\n${errors.length} test file(s) failed to load - refusing to run a partial suite:`);
    for (const e of errors) {
        const code = e.error.code
            ? ` [${e.error.code}]`
            : '';
        console.error(`  ${e.file}${code}: ${e.error.message}`);
    }
    console.error(describeSystem());
    console.error('These files were NOT tested. Fix them, or set MAGIC_TEST_ALLOW_PARTIAL=1 to run anyway.');
    // stderr/stdout to a pipe is asynchronous: give the writes a tick to land
    // before the process goes away.
    setTimeout(() => {
        process.exit(1);
    }, 0);
};
const init = async () => {
    try {
        // --failed-only (quiet): silent except failing tests and the final
        // summary - no banner, no progress line, no system describe.
        const failedOnlyQuiet = env.isFailedOnly() && !env.isVerbose();
        // Consume the sharding IPC env vars (set by the t.ts CLI for this
        // unit.js child) as early as possible: worker threads snapshot
        // process.env at creation, so any thread or child spawned before this
        // line must not see them — and they must never reach grandchild
        // processes (fixture `t` runs spawned by self-spawning tests would
        // otherwise inherit a sharded view and report a different test count).
        const shardConfig = getShardConfig();
        // The magic-app injection is setup noise (it logs a "prepare" timing
        // line): capture and drop its output in failed-only quiet mode. A thrown
        // error still propagates - the finally restores the streams before the
        // catch in init() logs it.
        if (failedOnlyQuiet) {
            const injectSession = beginOutputCapture();
            try {
                await runCaptured(injectSession, () => maybeInjectMagic());
            }
            finally {
                endOutputCapture(injectSession);
            }
        }
        else {
            await maybeInjectMagic();
        }
        markPhase('prepare');
        // Reset state between runs to prevent stale cache issues
        resetVisitedDirs();
        // One-line environment summary (cgroup limits, effective cpus, memory,
        // pressure). Cheap, and the difference between a solvable CI log and an
        // archaeology session.
        if (shouldDescribeSystem() && !failedOnlyQuiet) {
            log(describeSystem());
        }
        // Drop compile-cache manifest entries whose source no longer exists
        // (e.g. /tmp fixture packages created by test runs). Fire-and-forget:
        // collection below doesn't depend on it, and a failed sweep must never
        // break the run.
        void sweepStaleManifest().catch(() => undefined);
        // Progress tracking for test collection
        let testFileCount = 0;
        const onProgress = (count) => {
            if (count > testFileCount) {
                testFileCount = count;
                if (!failedOnlyQuiet) {
                    process.stdout.write(`\rCollecting tests: ${count} files processed`);
                }
            }
        };
        // --filter selection: collect only the given files/dirs and skip the
        // auto-generated .d.ts type-check suites (they are keyed on dist/ paths
        // and would defeat a single-file run)
        const testPaths = getTestPaths();
        let tests;
        let collectionErrors = [];
        if (testPaths.length > 0) {
            const selected = await readTestPaths(testPaths, onProgress);
            tests = selected.tests;
            collectionErrors = selected.errors;
            // progress callbacks report per-root counters; use the summed count
            testFileCount = selected.fileCount;
            process.stdout.write('\r' + ' '.repeat(50) + '\r');
            if (Object.keys(tests).length === 0) {
                log.error(`NO tests matched: ${testPaths.join(', ')}`);
                process.exit(1);
            }
        }
        else {
            const collected = await collectRecursive('', onProgress);
            tests = collected.tests;
            collectionErrors = collected.errors;
            // Inject virtual .d.ts type-check suites (one test per declared symbol
            // plus a "file compiles" test per declaration file) so `npm run test`
            // also verifies the package's declaration files automatically.
            // Disable with MAGIC_TEST_SKIP_DTS_TESTS=1.
            if (!process.env.MAGIC_TEST_SKIP_DTS_TESTS) {
                try {
                    const { suites: dtsSuites, results: dtsResults } = await buildDtsTestSuites(process.cwd(), getDtsExcludes());
                    for (const [key, suite] of Object.entries(dtsSuites)) {
                        tests[key] = suite;
                    }
                    // hand the per-file verdicts to the parent so the coverage report
                    // can count declaration files as covered (no-op without the env)
                    await writeDtsCoverageResults(dtsResults);
                }
                catch (e) {
                    // d.ts test generation must never break test collection
                    console.error('Failed to generate .d.ts type tests:', e);
                }
            }
        }
        // Clear the progress line
        if (!failedOnlyQuiet) {
            process.stdout.write('\r' + ' '.repeat(50) + '\r');
        }
        markPhase('collection');
        // A dropped test file is a silent lie: the run would report a green suite
        // that never executed most of the tests (and publish the package). Fail the
        // run instead; MAGIC_TEST_ALLOW_PARTIAL=1 opts back into the old behaviour.
        if (collectionErrors.length > 0) {
            if (process.env.MAGIC_TEST_ALLOW_PARTIAL !== '1') {
                failCollection(collectionErrors);
                return;
            }
            log.warn(`${collectionErrors.length} test file(s) failed to load ` +
                `(MAGIC_TEST_ALLOW_PARTIAL=1) - their tests are NOT running:`);
            for (const e of collectionErrors) {
                console.error(`  ${e.file}: ${e.error.message}`);
            }
        }
        if (tests) {
            // Count total tests. Mirrors how the runner expands suites so the
            // annotation matches what will actually run: nested suite objects (no
            // own fn, with a tests array) recurse into their tests, lazy function
            // suite values are awaited, single-test objects count as one — and test
            // fns are never invoked (counting stays side-effect free).
            // `key` is the object-entry key the suite sits under — the name the
            // runner's single-test FN filter matches against.
            const countTests = (obj, key) => {
                if (!obj) {
                    // null/missing suite: the runner reports E_EMPTY_SUITE, no tests.
                    return 0;
                }
                if (is.function(obj)) {
                    // Function-valued suite: runSuite runs nothing for it (neither
                    // array nor objectNative) — counting it would overcount.
                    return 0;
                }
                if (is.array(obj)) {
                    let sum = 0;
                    for (const entry of obj) {
                        if (entry && is.objectNative(entry)) {
                            if ('fn' in entry) {
                                // Plain test (fn may be a literal value).
                                sum += 1;
                            }
                            else if (is.object(entry.tests)) {
                                // Nested suite object: runTest delegates it to runSuite.
                                sum += countTests(entry.tests);
                            }
                            // Entries without fn/tests: runTest skips them (E_TEST_NO_FN).
                        }
                    }
                    return sum;
                }
                if (is.objectNative(obj)) {
                    // Single-test object suite: runs only when the FN env names it.
                    if ('fn' in obj && is.function(obj.fn)) {
                        return key !== undefined && getFNS().includes(key) ? 1 : 0;
                    }
                    // Object suite with a tests array: runTestObject runs that array
                    // and nothing else.
                    if (is.array(obj.tests)) {
                        return countTests(obj.tests);
                    }
                    // Suite object / file record: every non-hook key is a nested suite.
                    let sum = 0;
                    for (const [entryKey, value] of Object.entries(obj)) {
                        if (entryKey === 'beforeAll' ||
                            entryKey === 'afterAll' ||
                            entryKey === 'beforeEach' ||
                            entryKey === 'afterEach' ||
                            entryKey === 'fn' ||
                            entryKey === 'tests') {
                            continue;
                        }
                        sum += countTests(value, entryKey);
                    }
                    return sum;
                }
                return 0;
            };
            const totalTests = countTests(tests);
            if (!failedOnlyQuiet) {
                log.annotate(`Found ${totalTests} tests across ${testFileCount} files\n`);
            }
        }
        if (!tests) {
            log.error('NO tests specified');
            process.exit(1);
        }
        // Compile the component graphs once on the main thread so the test
        // workers reuse the shared disk cache instead of each re-importing the
        // package graphs (see prewarmComponents.ts).
        await prewarmComponentGraphs(tests);
        markPhase('prewarm');
        const { shards, shardId, workers } = shardConfig;
        const outcome = await run(tests, { shards, shardId, workers, globalStartTime });
        markPhase('execution');
        // run() no longer exits the process — the CLI decides the exit code.
        // process.exitCode (not process.exit) lets stdout flush first: a hard
        // exit under load can drop the still-queued report (rare flake).
        process.exitCode = is.instance(outcome, Error) || (outcome && outcome.failed) ? 1 : 0;
        // The run is over: tear down the helper workers (dts type-check, loader
        // bridge, manifest writer, DOM shim). Their message channels keep the
        // event loop REF'D even after worker.unref() - the implicit IPC port
        // cannot be unref'd - so without this the process sits idle after the
        // final "Ran ..." line until each worker's quiet-period timer fires:
        // seconds of dead time per run. No loader task, type check, manifest
        // mutation or shim message can arrive after run() returns.
        teardownWorkers();
        markPhase('teardown');
        // The TS loader installs happy-dom globals process-wide (needed for
        // .svelte.ts imports); the per-test/suite timer scopes already swept
        // what tests owned. Whatever is still pending in the process registry
        // escaped scoping (module-top-level schedules, replaced globals) and is
        // no longer live test work — release it so the process exits naturally.
        releaseDomHandles();
        // Phase report (MAGIC_TEST_PHASES=1): stderr, so stdout stays parseable.
        printPhases('unit');
        // Backstop for pathological handles (stuck worker thread, never-EOFed
        // child pipe): hard-exit 30s after the report. unref'd — in the healthy
        // case the process exits long before it fires (zero added latency).
        setTimeout(() => {
            process.exit(process.exitCode ?? 0);
        }, 30_000).unref();
    }
    catch (e) {
        // Node convention: errors carry a `code`. ErrnoException's extra fields
        // are all optional, so a plain Error assigns to it without a lie
        // (CustomError would require type/msg the catch never produces).
        const err = is.error(e) ? e : new Error(String(e));
        err.code = 'E_MAGIC_TEST';
        if (process.env.MAGIC_TEST_VERBOSE_ERRORS) {
            console.error('Import/runtime error:', err);
        }
        log.error(err);
        process.exit(1);
    }
};
export const handleError = (error) => {
    if (is.string(error)) {
        error = new Error(error);
    }
    log.error(error.name, error.message);
    if (error.stack) {
        const stack = error.stack.replace(error.name, '').replace(error.message, '');
        log.warn('stacktrace', stack);
    }
    process.exit(1);
};
export const shutdown = async () => {
    log.warn('Received shutdown signal, aborting tests...');
    await abort();
    process.exit(1);
};
// Only run the unit runner and install global handlers when executed
// directly (node dist/bin/unit.js). Importing this module (e.g. from tests)
// must not kick off the run or register process-level handlers.
// fs.realpath resolves symlinks so the check works when the bin is invoked
// via a symlinked node_modules (e.g. pnpm, npm workspaces).
const isMain = process.argv[1] && (await fs.realpath(process.argv[1])) === fileURLToPath(import.meta.url);
if (isMain) {
    init();
    process.on('unhandledRejection', handleError).on('uncaughtException', handleError);
    process.on('SIGTERM', shutdown).on('SIGINT', shutdown);
}
//# sourceMappingURL=unit.js.map
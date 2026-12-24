/**
 * Prewarm the component compile graphs before the test workers start.
 *
 * Every isolated test worker re-imports the component's full module graph
 * (package barrel + svelte dependencies) on its first mount. With the default
 * worker count (cores - 2) that is N× redundant compile work — the dominant
 * cost of a cold run, and under machine load it pushes individual tests past
 * the per-test timeout (rotating flakes). Importing each referenced component
 * here compiles the graphs once; the loader records everything in the shared
 * disk cache (manifest + compiled temp files), so the test workers reuse the
 * compiled output instead of recompiling it.
 *
 * The prewarm runs on a small pool of dedicated worker threads (default 4)
 * so the cold build is parallel. It is best-effort: failures (including a
 * global timeout) never fail the run — a worker will surface a real error
 * during the actual test.
 *
 * MAGIC_TEST_PREWARM=0 disables the prewarm.
 * MAGIC_TEST_PREWARM_WORKERS sets the prewarm thread count (default: half the
 * effective CPU count, capped at 4 - see lib/system/derive.ts).
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import log from '@magic/log';
import { loadManifest, getCachedCompile } from '../../lib/caches/persistentCache.js';
import { collectComponentPaths, resolveComponentPath, } from '../../lib/svelte/compile/warmComponentCompiles.js';
import { getPrewarmWorkers } from '../../lib/system/index.js';
import { traceStart, traceEnd } from '../../lib/trace/timing.js';
const DEFAULT_PREWARM_TIMEOUT_MS = 120_000;
const WARM_PROBE_SAMPLE = 5;
/**
 * Skip the prewarm when the component graphs are already warm: a fresh/cold
 * cache is the case the prewarm protects against; on a warm cache it is pure
 * overhead (measured: ~640ms per warm run when the probe misfires).
 *
 * The sample is the RESOLVED COMPONENT SOURCES themselves — the exact files
 * the prewarm workers are about to compile. A hit means a previous run
 * already compiled this graph and the test workers will reuse the disk cache.
 *
 * Probing arbitrary manifest entries instead (the previous approach) cannot
 * work: the project's node_modules manifest keys are dominated by test
 * fixture packages that runs create and delete (their entries always miss —
 * the sources are gone — so the probe could never return true), or are swept
 * to empty between runs (empty list → false). The components in hand are the
 * only honest sample.
 */
const graphLooksWarm = async (urls) => {
    const m = await loadManifest();
    if (!m) {
        return false;
    }
    for (const url of urls.slice(0, WARM_PROBE_SAMPLE)) {
        try {
            if (await getCachedCompile(fileURLToPath(url))) {
                return true;
            }
        }
        catch {
            // source deleted since recording → stale entry, keep probing
        }
    }
    return false;
};
const chunk = (arr, size) => {
    const out = [];
    for (let i = 0; i < arr.length; i += size) {
        out.push(arr.slice(i, i + size));
    }
    return out;
};
const runPrewarmWorker = (urls, timeoutMs) => {
    return new Promise(resolve => {
        let settled = false;
        const finish = (results) => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            void worker.terminate();
            resolve(results);
        };
        const failed = (error) => urls.map(url => ({ url, ok: false, error }));
        const worker = new Worker(new URL('./prewarmWorker.js', import.meta.url), {
            workerData: { urls },
            // Prewarm workers stay on the LAZY DOM (MAGIC_TEST_LAZY_DOM=1): they
            // only import component module graphs to warm the compile cache — no
            // test code runs here, so the File/Blob brand race (P3) cannot happen,
            // and a component that does touch the DOM at module level still gets
            // the build via the lazy getters (just deferred). Skipping the eager
            // build saves ~250ms x prewarmWorkers of startup per run.
            env: { ...process.env, MAGIC_TEST_LAZY_DOM: '1' },
        });
        const timer = setTimeout(() => finish(failed('prewarm timeout')), timeoutMs);
        worker.on('message', message => finish(message));
        worker.on('error', error => finish(failed(String(error))));
        worker.on('exit', () => finish([]));
    });
};
export const prewarmComponentGraphs = async (tests) => {
    if (process.env.MAGIC_TEST_PREWARM === '0') {
        return;
    }
    const components = new Set();
    collectComponentPaths(tests, components, new WeakSet());
    if (components.size === 0) {
        return;
    }
    const urls = [];
    for (const component of components) {
        const abs = await resolveComponentPath(component);
        if (abs) {
            urls.push(pathToFileURL(abs).href);
        }
    }
    if (urls.length === 0) {
        return;
    }
    // Warm cache → nothing to build; the test workers reuse the disk cache
    // directly (the probe is a handful of hash checks, not a graph walk).
    if (await graphLooksWarm(urls)) {
        return;
    }
    if (urls.length === 0) {
        return;
    }
    // Sized from the container-aware CPU count (see lib/system/derive.ts): four
    // prewarm threads on a 1-CPU container starve the very compilation they exist
    // to speed up. MAGIC_TEST_PREWARM_WORKERS overrides (handled in getPrewarmWorkers).
    const workerCount = Math.max(1, Math.min(getPrewarmWorkers(), urls.length));
    const timeoutMs = Number(process.env.MAGIC_TEST_PREWARM_TIMEOUT_MS) || DEFAULT_PREWARM_TIMEOUT_MS;
    const id = traceStart('prewarmComponents');
    const slices = chunk(urls, Math.ceil(urls.length / workerCount));
    const results = (await Promise.all(slices.map(slice => runPrewarmWorker(slice, timeoutMs)))).flat();
    const warmed = results.filter(r => r.ok).length;
    const failed = results.length - warmed;
    if (failed > 0 && process.env.MAGIC_TEST_VERBOSE_ERRORS) {
        for (const r of results) {
            if (!r.ok) {
                log.error('[prewarm] failed to import', r.url, r.error);
            }
        }
    }
    traceEnd(id, `${warmed} warmed, ${failed} failed`);
};
//# sourceMappingURL=prewarmComponents.js.map
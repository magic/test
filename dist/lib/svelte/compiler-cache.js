import { isMainThread } from 'node:worker_threads';
// Pre-import cache for svelte/compiler to avoid repeated dynamic imports
let svelteCompiler = null;
let loadError = null;
/**
 * Kick off the svelte/compiler import in the background as soon as this
 * module loads, so the one-time import cost never lands inside a test's
 * timeout or behind a wall of concurrent first-compile callers.
 *
 * Why this matters: the first compile in a process does `import('svelte/compiler')`
 * on the critical path. That import flows through the single off-thread ESM
 * loader, and in a loaded run it takes well over a second while every other
 * module load (collection, test imports) is queued behind it. All concurrent
 * first-compile callers share the pending promise, so one cold import serializes
 * the whole svelte suite block (~4.5 s of the run phase on the dev machine).
 * Starting the import at module load overlaps it with collection/prewarm.
 *
 * Main thread only: worker threads have their own loader queue that is already
 * busy importing the barrel + the test file; queuing ~100 extra compiler
 * modules there would slow the test-file import for workers that may never
 * compile anything.
 *
 * Fire-and-forget: never blocks module evaluation. On failure we deliberately
 * do NOT record a loadError — the first real getSvelteCompiler call retries
 * (and records the error there, preserving the original behavior for a
 * genuinely missing svelte install).
 */
if (isMainThread) {
    void import('svelte/compiler')
        .then(mod => {
        if (!svelteCompiler) {
            svelteCompiler = mod;
        }
    })
        .catch(() => {
        // leave svelteCompiler null; the first real call retries and reports
    });
}
export const getSvelteCompiler = async () => {
    if (loadError) {
        throw loadError;
    }
    if (!svelteCompiler) {
        try {
            svelteCompiler = await import('svelte/compiler');
        }
        catch {
            loadError = new Error('svelte not installed. Run: npm install svelte');
            throw loadError;
        }
    }
    return svelteCompiler;
};
//# sourceMappingURL=compiler-cache.js.map
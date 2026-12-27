/**
 * The bridge: synchronous hooks calling into the async pipeline.
 *
 * module.registerHooks() (the DEP0205 replacement for module.register())
 * only accepts SYNCHRONOUS hook functions. Most of the loader's work is
 * sync-able (node:fs *Sync probes, the synchronous typescript/sync
 * transpiler, svelte's synchronous compileModule), but a few things cannot
 * be synchronous by nature:
 *
 *   - importing the user's vite.config.js (real ESM module evaluation),
 *   - fetching remote http(s) modules,
 *   - the full .svelte compile pipeline on a cache miss (async import
 *     resolution, barrel compilation, manifest recording).
 *
 * Those run in ONE helper worker thread that hosts the existing async
 * pipeline unchanged. The calling (sync) hook posts the task on a dedicated
 * MessageChannel and blocks on an Atomics.wait over a SharedArrayBuffer
 * until the worker signals completion — the same wall-clock behavior as the
 * old async loader (the importing thread waited for its loader thread), just
 * without the deprecation and the inter-thread hook serialization.
 *
 * The worker is spawned lazily on the first task and unref'd: processes that
 * never need an async task (warm cache, no vite config, no remote modules)
 * never pay for it, and it never keeps the process alive.
 */
/**
 * The sync-bridge task protocol. A discriminated union so the worker side
 * narrows each task's fields from `msg.type` — no per-field casts.
 */
export type BridgeTask = {
    type: 'aliases';
    configUrl: string;
    configDir: string;
} | {
    type: 'remote';
    url: string;
} | {
    type: 'remoteSource';
    url: string;
} | {
    type: 'compileSvelte';
    filePath: string;
} | {
    type: 'compileSvelteJs';
    filePath: string;
    source?: string;
};
export type BridgeRequest = BridgeTask & {
    id: number;
};
/**
 * Terminate every bridge worker on this thread and close their channels.
 * Called by the CLI once the run is over: no loader task can arrive after
 * the last import, and a live worker's message channel keeps the event loop
 * ref'd (worker.unref() does not unref the implicit IPC port).
 */
export declare const teardownBridgeWorkers: () => void;
/**
 * Run one task in the bridge worker and block until it completes.
 * Throws on task error, worker death, or timeout — callers surface the
 * message as the import error, exactly like a rejected async hook did.
 */
export declare const callBridge: <T extends Record<string, unknown>>(task: BridgeTask) => T;

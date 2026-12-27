import { workerData } from 'node:worker_threads';
import is from '@magic/types';
import { applyManifestMutationOnDisk, } from './persistentCache.js';
/**
 * Dedicated manifest writer.
 *
 * The ONLY thread that holds the manifest file lock in the normal path (see
 * persistentCache.ts). It receives serializable mutations from every thread in
 * the process, applies them one at a time under the lock, and posts the result
 * back. Because this thread never runs tests or compiles, its event loop never
 * backs up — so the lock is held for milliseconds instead of the ~10s a
 * starved caller thread used to hold it for.
 *
 * Mutations are processed through a promise chain (one at a time): the caller
 * threads are serialized per process by this queue, and the file lock remains
 * for cross-process safety (child processes / overlapping runs share the
 * manifest).
 */
// The main thread transfers a MessagePort (port2); it keeps this thread alive
// only while a mutation is in flight, and the main side unref's its port so a
// mutates-then-exits process can still exit.
const port = workerData.port;
// Serialize mutation processing: each handler waits for the previous one.
let queue = Promise.resolve();
port.on('message', (req) => {
    queue = queue.then(async () => {
        let response;
        try {
            const result = await applyManifestMutationOnDisk(req.mutation);
            response = { id: req.id, result };
        }
        catch (e) {
            response = { id: req.id, error: is.error(e) ? e.message : String(e) };
        }
        port.postMessage(response);
    });
});
//# sourceMappingURL=manifestWorker.js.map
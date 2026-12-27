/*
 * Worker entry for the .d.ts type check (see checkDtsFile in typeCheckDts.ts
 * for why the check lives here): the synchronous TypeScript program build
 * would block the caller's event loop for seconds, so it runs on this thread
 * instead. One worker per process; jobs arrive as { id, file, root } and are
 * answered with { id, ok, result | error }.
 *
 * The loader hooks are registered by the bootstrap in typeCheckDts.ts before
 * this module loads (a worker thread has none of its own), so the .ts import
 * below resolves in source runs.
 */
import { parentPort } from 'node:worker_threads';
import is from '@magic/types';
import { checkDtsFileImpl } from './typeCheckDts.js';
parentPort?.on('message', async (msg) => {
    try {
        const result = await checkDtsFileImpl(msg.file, msg.root);
        parentPort?.postMessage({ id: msg.id, ok: true, result });
    }
    catch (error) {
        const e = is.error(error) ? error : new Error(String(error));
        parentPort?.postMessage({
            id: msg.id,
            ok: false,
            // Structured clone drops the Error class — send the parts, rebuild on
            // the caller side (see typeCheckDts.ts).
            error: { name: e.name, message: e.message, stack: e.stack },
        });
    }
});
//# sourceMappingURL=typeCheckWorker.js.map
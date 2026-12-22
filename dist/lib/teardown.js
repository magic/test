import { teardownBridgeWorkers } from '../bin/lib/sync/bridge.js';
import { teardownManifestWorkers } from './caches/persistentCache.js';
import { teardownShimWorkers } from './dom/worker.js';
import { teardownDtsWorkers } from './dts/typeCheckDts.js';
/**
 * Terminate every helper worker thread the test machinery spawned on this
 * thread: dts type-check workers, loader bridge workers, manifest writer
 * workers and DOM-shim workers.
 *
 * `worker.unref()` does NOT unref a worker's implicit IPC port, so a live
 * worker's channel keeps the event loop REF'D after `run()` returns: a
 * programmatic consumer that calls `run()` and then waits for its own work
 * would sit idle until the workers' quiet-period timers fire (seconds of
 * dead time), and a hung shim worker would hold the process until a hard
 * exit backstop. The CLI calls this automatically once the run is over;
 * library consumers driving `run()` themselves should call it too, right
 * before they decide to exit.
 *
 * Safe to call any time after the run: no loader task, type check, manifest
 * mutation or shim message can arrive afterwards. The workers are lazily
 * respawned by their modules if anything ever asks again.
 */
export const teardownWorkers = () => {
    for (const teardown of [
        teardownDtsWorkers,
        teardownBridgeWorkers,
        teardownManifestWorkers,
        teardownShimWorkers,
    ]) {
        try {
            teardown();
        }
        catch {
            // teardown must never break the caller
        }
    }
};
//# sourceMappingURL=teardown.js.map
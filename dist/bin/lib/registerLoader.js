import mod from 'node:module';
import is from '@magic/types';
import { armDomLazy } from '../../lib/dom/globals.js';
import { markPhase } from '../../lib/trace/phases.js';
import { warmSyncAliases } from './sync/syncAliases.js';
import { load, resolve } from './tsLoader.js';
/**
 * Registers the Svelte/TypeScript loader hooks with Node's module system.
 *
 * Uses module.registerHooks() — module.register() is runtime-deprecated in
 * Node 26 (DEP0205) and registerHooks is its documented replacement. The
 * hooks are synchronous and run IN THIS THREAD (see ./tsLoader.ts); the
 * genuinely async work they cannot do inline (vite config imports, remote
 * http(s) modules, full .svelte compiles on a cache miss) is routed through
 * the bridge worker (./sync/bridge.ts), which hosts the existing async
 * pipeline unchanged.
 *
 * Registration is per-thread (sync hooks are NOT inherited by worker
 * threads): every thread that imports .ts/.svelte must import this module —
 * unit.ts, run/worker.ts, bin/lib/prewarmWorker.ts and the dts type-check
 * worker bootstrap each do.
 */
// Silence the ExperimentalWarning that node:module's stripTypeScriptTypes()
// emits on first call (used by tsLoader's stripTypesLinePreserving). Node's
// --disable-warning flag only filters by warning TYPE, which would hide EVERY
// experimental-feature warning; instead, drop just this one message and
// re-emit everything else through Node's default 'warning' listeners, so all
// other warnings keep their native formatting. Every thread that can trigger
// the warning loads TS modules, and those all import this module to register
// the hooks — one choke point covers main process, workers and bridge alike.
const defaultWarningListeners = process.listeners('warning');
process.removeAllListeners('warning');
process.on('warning', warning => {
    if (warning.name === 'ExperimentalWarning' && warning.message.includes('stripTypeScriptTypes')) {
        return;
    }
    for (const listener of defaultWarningListeners) {
        listener(warning);
    }
});
// Set up the DOM before any test module is imported: by default armDomLazy()
// builds the happy-dom window eagerly here (before the first test module is
// imported — .plans/COMPONENTS.md, P3), so .svelte.ts files using browser
// APIs never see a half-built global state; MAGIC_TEST_LAZY_DOM=1 defers the
// build to the first real DOM access instead. The sync hooks run in THIS
// thread, so the DOM globals must live here — the old async loader built its
// own DOM on the loader thread, which module evaluation never saw.
// Idempotent.
markPhase('loader-imports');
armDomLazy();
markPhase('dom-build');
// Pre-resolve the vite alias state for the cwd so the first aliased import
// does not pay the bridge spawn + config import on the critical path.
// Best-effort: a broken config surfaces on the first real lookup (which
// retries), like the async loader's init warm did.
try {
    warmSyncAliases();
}
catch {
    // best-effort
}
try {
    mod.registerHooks({ resolve, load });
}
catch (err) {
    const msg = is.error(err) ? err.message : String(err);
    process.stderr.write(`[registerLoader] ERROR: ${msg}\n`);
}
//# sourceMappingURL=registerLoader.js.map
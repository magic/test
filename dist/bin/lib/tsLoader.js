/**
 * The Svelte/TypeScript loader hooks — the SYNCHRONOUS flavor.
 *
 * Node 26 runtime-deprecates `module.register()` (DEP0205) and points at
 * `module.registerHooks()` as the replacement. registerHooks only accepts
 * synchronous hook functions, so this module is written sync-through:
 *
 *   - every fs probe is a node:fs *Sync call (bin/lib/sync/syncFs.ts),
 *   - TypeScript transpilation is synchronous by nature (TS 7 runs the
 *     compiler in a native process — lib/tsApi) behind a sync disk cache
 *     with the SAME key scheme as the async transpile cache,
 *   - svelte's compileModule is synchronous and lazily require()d (ESM
 *     require works without top-level await),
 *   - the genuinely async work — vite config imports, remote http(s)
 *     modules, and full .svelte compiles on a cache miss — runs in a helper
 *     worker thread (bin/lib/sync/bridge.ts) that hosts the existing async
 *     pipeline unchanged; the hook blocks on it with Atomics.wait, the same
 *     wall-clock behavior the async loader had (the importing thread waited
 *     for its loader thread).
 *
 * Sync hooks run IN the importing thread, so the concurrency machinery the
 * async loader needed (loader-thread promise dedup, write queue, circular-
 * import hang guards) has no counterpart here — a sync hook cannot overlap
 * with itself, and caches are plain per-thread maps.
 *
 * The hooks also see CommonJS `require()` resolution (the async loader never
 * did). Custom transformations are gated to ESM contexts (the `import`
 * condition / non-commonjs format): CJS keeps Node's native behavior
 * (including native type stripping for require('./x.ts')).
 *
 * Decomposition (2026-12): this file is the thin hook-export surface; the
 * strategies live in tsLoader/ submodules:
 *   - tsLoader/resolve.ts — the resolve hook's ordered strategy chain
 *   - tsLoader/load.ts    — the load hook's per-extension handlers
 *   - tsLoader/svelte.ts  — svelte availability, compiler, browser target,
 *                           svelte-only gates, package/cache-relative resolution
 *   - tsLoader/queries.ts — Vite query-import stubs (?worker&url etc.)
 *   - tsLoader/appShims.ts — $app shims + $app/env subpath synthesis
 *   - tsLoader/packages.ts — # import-map resolution
 *   - tsLoader/cache.ts   — per-thread memo maps
 */
import { traceStart, traceEnd } from '../../lib/trace/timing.js';
import { resolveSync } from './tsLoader/resolve.js';
import { loadSync } from './tsLoader/load.js';
// ---------------------------------------------------------------------------
// Hook exports — registered via module.registerHooks() in bin/lib/registerLoader
// ---------------------------------------------------------------------------
/**
 * The synchronous resolve hook. CommonJS `require()` resolution also passes
 * through here (the async loader never saw it): the custom transformations
 * below are ESM semantics, so CJS contexts (the `require` condition without
 * `import`) go straight to the default resolver — Node's native behavior,
 * including type stripping for require('./x.ts').
 */
export const resolve = (specifier, context, nextResolve) => {
    const id = traceStart(`tsLoader.resolve ${specifier.split('/').pop() || specifier}`);
    try {
        if (context.conditions && !context.conditions.includes('import')) {
            return nextResolve(specifier, context);
        }
        return resolveSync(specifier, context, nextResolve);
    }
    finally {
        traceEnd(id);
    }
};
/**
 * The synchronous load hook. CommonJS files (format 'commonjs') keep Node's
 * native loading: the transformations below target ESM sources.
 */
export const load = (url, context, nextLoad) => {
    const id = traceStart(`tsLoader.load ${url.split('/').pop() || url}`);
    try {
        if (context.format === 'commonjs') {
            return nextLoad(url, context);
        }
        return loadSync(url, context, nextLoad);
    }
    finally {
        traceEnd(id);
    }
};
// Strategy entry points (resolveSync / loadSync) and hook types live in the
// submodules (tsLoader/resolve.ts, tsLoader/load.ts) — import them from there
// directly; this barrel exports only the registered hooks.
//# sourceMappingURL=tsLoader.js.map
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from '@magic/fs';
import is from '@magic/types';
import { CACHE_DIR, getCwd } from '../../../constants.js';
import { isObj } from '../../../lib/guards.js';
import { traceStart, traceEnd } from '../../../lib/trace/timing.js';
import { mkdirpSync, writeTextAtomic } from './syncFs.js';
/**
 * Synchronous twin of bin/lib/transpileCache.ts (cachedTranspile) for the
 * registerHooks() loader — same on-disk contract, same cache KEY SCHEME
 * (sha256 of typescript-version + source), so main-thread (async) and
 * hook-thread (sync) compiles share one cache under CACHE_DIR/transpile.
 *
 * The transpiler itself is already synchronous (TS 7 runs the compiler in a
 * native process — lib/tsApi), so the only async parts of cachedTranspile
 * were the fs calls and the lazy import of the typescript package. Here:
 *   - disk layer: readFileSync / writeTextAtomic (temp + rename),
 *   - lazy transpiler load: require() of the ESM tsTranspile module (Node
 *     supports require(esm) since 22.12 for modules without top-level
 *     await) — a cache-warm process still NEVER loads `typescript`,
 *   - the bounded memory layer and the amortized disk sweep mirror the
 *     async implementation.
 */
const TRANSPILE_DIR = () => path.join(getCwd(), CACHE_DIR, 'transpile');
// Bounded in-memory layer (per-thread).
const memory = new Map();
const MEMORY_CAP = 2048;
// Cap the on-disk layer; when exceeded, drop the oldest entries (best-effort,
// amortized — the check itself is a single readdir that runs rarely).
const DISK_CAP = 4096;
let diskWrites = 0;
const diskSweepSync = () => {
    try {
        const files = fs
            .readdirSync(TRANSPILE_DIR(), { withFileTypes: true })
            .filter(e => e.isFile() && e.name.endsWith('.js'))
            .map(e => path.join(TRANSPILE_DIR(), e.name));
        if (files.length > DISK_CAP) {
            const entries = files
                .map(f => {
                try {
                    return { f, mtime: fs.statSync(f).mtimeMs };
                }
                catch {
                    return null;
                }
            })
                .filter((e) => e !== null);
            entries.sort((a, b) => a.mtime - b.mtime);
            for (const e of entries.slice(0, entries.length - Math.floor(DISK_CAP / 2))) {
                try {
                    fs.rmSync(e.f, { force: true });
                }
                catch {
                    // best-effort
                }
            }
        }
    }
    catch {
        // sweep is best-effort
    }
};
// Lazily loaded transpiler + typescript package version (mixed into the hash
// so a typescript upgrade can never serve output from an older version).
let transpiler = null;
let tsVersion = null;
const loadTranspilerSync = () => {
    if (!transpiler) {
        // require(esm): tsTranspile has no top-level await, so Node evaluates it
        // synchronously — the lazy-load trick the async version gets from a
        // dynamic import, without the await. require() does NOT go through the
        // loader hooks, so the .js specifier (dist layout) needs a .ts probe for
        // source runs, where the module only exists as .ts.
        const req = createRequire(import.meta.url);
        let mod;
        try {
            mod = req('../tsTranspile.js');
        }
        catch (e) {
            if (!(isObj(e) && e.code === 'MODULE_NOT_FOUND')) {
                throw e;
            }
            mod = req('../tsTranspile.ts');
        }
        transpiler = mod.transpileWithTypescript;
        try {
            const raw = fs.readFileSync(path.join(getCwd(), 'node_modules', 'typescript', 'package.json'), 'utf-8');
            tsVersion = JSON.parse(raw).version ?? 'unknown';
        }
        catch {
            tsVersion = 'unknown';
        }
    }
    return transpiler;
};
const cacheEnabled = () => process.env.MAGIC_TEST_COMPILE_CACHE !== '0';
export const cachedTranspileSync = (code) => {
    const id = traceStart('transpileCache.sync');
    try {
        const key = crypto
            .createHash('sha256')
            .update((tsVersion ?? 'unknown') + '\0' + code)
            .digest('hex')
            .slice(0, 32);
        const mem = memory.get(key);
        if (mem !== undefined) {
            traceEnd(id, 'mem hit');
            return mem;
        }
        const file = path.join(TRANSPILE_DIR(), key + '.js');
        if (cacheEnabled()) {
            try {
                const js = fs.readFileSync(file, 'utf-8');
                if (memory.size < MEMORY_CAP) {
                    memory.set(key, js);
                }
                traceEnd(id, 'disk hit');
                return js;
            }
            catch {
                // miss — compile below
            }
        }
        const impl = loadTranspilerSync();
        const js = impl(code);
        if (memory.size < MEMORY_CAP) {
            memory.set(key, js);
        }
        if (cacheEnabled()) {
            try {
                mkdirpSync(TRANSPILE_DIR());
                writeTextAtomic(file, js);
                // Amortized disk-size guard (the check is a single readdir and runs
                // at most once per 64 disk writes).
                if (++diskWrites % 64 === 0) {
                    diskSweepSync();
                }
            }
            catch {
                // best-effort persistence; a failed write only costs the next miss
            }
        }
        traceEnd(id, 'miss');
        return js;
    }
    catch (e) {
        traceEnd(id, `ERROR: ${is.error(e) ? e.message : String(e)}`);
        throw e;
    }
};
//# sourceMappingURL=syncTranspile.js.map
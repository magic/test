import path from 'node:path';
import fs from '@magic/fs';
import { CACHE_DIR, getCwd } from '../../constants.js';
import { dropManifestEntries } from './persistentCache.js';
/**
 * Bounded growth for the compile cache.
 *
 * Everything under CACHE_DIR is derived: a deleted artifact is a cache miss,
 * and a miss recompiles, refetches or rewrites. The only file that is not
 * derived is the manifest itself (and its lock) — deleting either would throw
 * away every entry, so both are excluded from eviction.
 *
 * The cache had no bound at all. `sweepStaleManifest` drops manifest ENTRIES
 * whose source is gone but never the files behind them, and the transpile
 * layer's own cap was dead code (see getFiles in @magic/fs) until 0.3.67. A
 * CI job that caches MAGIC_TEST_CACHE_DIR between runs therefore only ever
 * grew: 25 MB for a project with 436 compiled components, and no ceiling.
 */
/** Files that must never be evicted. */
const PROTECTED = new Set(['manifest.json', 'manifest.lock', 'discovery.json']);
/** Transient write targets — another process may be mid-write on them. */
const isTemp = (name) => name.endsWith('.tmp');
/**
 * One pass over the cache. Costs a stat per file (~1300 for a project with 436
 * compiled components), which is why the caller decides when it is worth it —
 * the cap check does it on every run, the `--cache` report on demand.
 */
export const walkCache = async (dir = path.join(getCwd(), CACHE_DIR)) => {
    const files = [];
    let bytes = 0;
    const walk = async (current) => {
        let entries;
        try {
            entries = await fs.readdir(current, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
                await walk(full);
                continue;
            }
            if (!entry.isFile() || isTemp(entry.name) || PROTECTED.has(entry.name)) {
                continue;
            }
            try {
                const stat = await fs.stat(full);
                files.push({ path: full, size: stat.size, mtime: stat.mtimeMs });
                bytes += stat.size;
            }
            catch {
                // gone between readdir and stat — nothing to account for
            }
        }
    };
    const exists = await fs.exists(dir).catch(() => false);
    if (!exists) {
        return { files, bytes, evictableBytes: 0, missing: true };
    }
    await walk(dir);
    return { files, bytes, evictableBytes: bytes, missing: false };
};
/** Default ceiling. Generous: a real project's cache is single-digit MB. */
export const DEFAULT_CACHE_MAX_MB = 512;
export const getCacheMaxBytes = () => {
    const raw = process.env.MAGIC_TEST_CACHE_MAX_MB;
    if (raw === undefined) {
        return DEFAULT_CACHE_MAX_MB * 1024 * 1024;
    }
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
        return DEFAULT_CACHE_MAX_MB * 1024 * 1024;
    }
    // 0 (or less) disables the cap entirely
    return parsed > 0 ? parsed * 1024 * 1024 : 0;
};
/**
 * Manifest key an artifact stands for, or undefined when it is not a
 * manifest-tracked compile artifact (transpile output, processed mirrors,
 * remote fetches and stubs are keyed differently and are simply derived files).
 */
const manifestKeyFor = (artifact, cacheDir = path.join(getCwd(), CACHE_DIR)) => {
    const rel = path.relative(cacheDir, artifact);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
        return undefined;
    }
    // <cache>/<rel>.svelte.js  ->  <cwd>/<rel>.svelte   (getCacheRelPath, inverted)
    if (rel.endsWith('.svelte.js')) {
        return path.resolve(getCwd(), rel.slice(0, -'.js'.length));
    }
    return undefined;
};
export const enforceCacheCap = async (options = {}) => {
    const capBytes = options.capBytes ?? getCacheMaxBytes();
    const result = {
        enabled: capBytes > 0,
        capBytes,
        bytes: 0,
        seenBytes: 0,
        evicted: 0,
        freedBytes: 0,
        entriesDropped: 0,
    };
    // Disabled: skip the walk entirely — a cap nobody asked for must cost nothing.
    if (!result.enabled) {
        return result;
    }
    const cacheDir = options.dir ?? path.join(getCwd(), CACHE_DIR);
    const walk = await walkCache(cacheDir);
    result.bytes = walk.bytes;
    result.seenBytes = walk.bytes;
    if (walk.missing || walk.bytes <= capBytes) {
        return result;
    }
    /*
     * Never evict what this run produced: those files are the ones the run is
     * about to import, and a compiled artifact is an import target — deleting one
     * mid-run is an ERR_MODULE_NOT_FOUND, not a cache miss. Anything older than
     * this process is fair game (and a file another concurrent run just wrote is
     * newer than this process too, so it is skipped as well).
     */
    const notBefore = options.notBefore ?? Date.now();
    const sorted = walk.files.filter(f => f.mtime < notBefore).sort((a, b) => a.mtime - b.mtime);
    let freed = 0;
    let evicted = 0;
    const dropped = new Set();
    // Down to half, so a cache that oscillates around the cap does not sweep on
    // every single run.
    const target = capBytes / 2;
    for (const file of sorted) {
        if (walk.bytes - freed <= target) {
            break;
        }
        try {
            await fs.rmrf(file.path);
            freed += file.size;
            evicted++;
            const key = manifestKeyFor(file.path, cacheDir);
            if (key) {
                dropped.add(key);
            }
        }
        catch {
            // another process got to it first
        }
    }
    result.evicted = evicted;
    result.freedBytes = freed;
    result.bytes = walk.bytes - freed;
    if (dropped.size > 0) {
        result.entriesDropped = await dropManifestEntries(dropped).catch(() => 0);
    }
    return result;
};
//# sourceMappingURL=cap.js.map
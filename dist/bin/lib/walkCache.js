/* ---------------------------------------------------------------------------
 * Disk cache for the test-dir walk structure (readRecursive).
 *
 * Every run re-walks test/: readdir + realpath + stat per entry. The walk
 * only needs the STRUCTURE (names, file/dir types, realpaths for symlink
 * cycle detection) — content is re-read by import() anyway — so it can be
 * cached and validated per directory by its mtime (adding/removing/renaming
 * an entry updates the dir mtime on POSIX and NTFS; in-place file edits
 * leave the entry list valid).
 *
 * Lives in node_modules/.magic-test-cache/discovery.json and is cleared with
 * the rest of the cache by clearCache() (it rm's the whole CACHE_DIR).
 * Writes are fire-and-forget with atomic rename; a torn write can never
 * poison the cache (it simply fails validation and forces a re-walk).
 * ------------------------------------------------------------------------- */
import path from 'node:path';
import fs from '@magic/fs';
import is from '@magic/types';
import { CACHE_DIR } from '../../constants.js';
import { writeAtomic } from '../../lib/caches/persistentCache.js';
const FILE = path.join(CACHE_DIR, 'discovery.json');
let cache = null;
let loadPromise = null;
/**
 * Load the walk cache once per process. A missing or corrupt file yields an
 * empty cache (the walk records a fresh one); the process never fails.
 */
export const loadWalkCache = () => {
    loadPromise ??= (async () => {
        try {
            const data = JSON.parse(await fs.readFile(FILE, 'utf-8'));
            if (is.objectNative(data) && is.objectNative(data.dirs)) {
                cache = { dirs: data.dirs };
            }
        }
        catch {
            // missing/corrupt: fall through to empty cache
        }
        return (cache ??= { dirs: {} });
    })();
    return loadPromise;
};
/**
 * Cached entry list for a directory, or undefined when absent or stale
 * (caller re-walks). Validation is one stat per directory: the recorded
 * dir mtime must still match.
 */
export const getWalkDir = async (w, targetDir, relDir) => {
    const dir = w.dirs[relDir];
    if (!dir) {
        return undefined;
    }
    try {
        const st = await fs.stat(targetDir);
        if (st.mtimeMs === dir.mtime) {
            return dir;
        }
    }
    catch {
        // dir gone
    }
    return undefined;
};
/** Record a freshly walked dir (in-memory only; saveWalkCache persists). */
export const recordWalkDir = (w, relDir, mtime, entries) => {
    w.dirs[relDir] = { mtime, entries };
};
/** Fire-and-forget atomic save; failures never affect the run. */
export const saveWalkCache = (w) => {
    void writeAtomic(FILE, JSON.stringify(w)).catch(() => undefined);
};
/** Test hook: drop the in-process state (fresh load next call). */
export const resetWalkCacheForTests = () => {
    cache = null;
    loadPromise = null;
};
//# sourceMappingURL=walkCache.js.map
import path from 'node:path';
// Persistent disk cache for compiled Svelte files, transpiled TS, the test-dir
// walk and the compile manifest.
const DEFAULT_CACHE_DIR = 'node_modules/.magic-test-cache';
/**
 * Current working directory, read lazily so process.chdir() is respected.
 */
export const getCwd = () => process.cwd();
/**
 * Cache directory, cwd-relative.
 *
 * MAGIC_TEST_CACHE_DIR moves it out of `node_modules` so CI can cache it
 * between jobs: `npm ci` deletes node_modules wholesale, which would otherwise
 * throw away every compiled artifact and force a cold (and timeout-prone) run.
 *
 * The value is resolved against the cwd and must stay inside the project: the
 * runner joins it onto the cwd in ~20 places (and compares path prefixes to
 * decide whether a module came from the cache), so an absolute path outside the
 * project would corrupt those joins. Anything unusable falls back to the
 * default with a warning rather than throwing - this module is imported by the
 * loader thread and by every test file.
 */
export const getCacheDir = () => {
    const raw = process.env.MAGIC_TEST_CACHE_DIR;
    if (!raw || raw === DEFAULT_CACHE_DIR) {
        return DEFAULT_CACHE_DIR;
    }
    const cwd = process.cwd();
    const abs = path.resolve(cwd, raw);
    if (!abs.startsWith(cwd + path.sep)) {
        console.warn(`[magic-test] MAGIC_TEST_CACHE_DIR must live inside the project (${cwd}); ` +
            `ignoring "${raw}" and using ${DEFAULT_CACHE_DIR}`);
        return DEFAULT_CACHE_DIR;
    }
    const relative = path.relative(cwd, abs);
    return relative === '' ? DEFAULT_CACHE_DIR : relative;
};
export const CACHE_DIR = getCacheDir();
export const DEFAULT_TEST_TIMEOUT = 30_000;
//# sourceMappingURL=constants.js.map
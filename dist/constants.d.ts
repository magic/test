/**
 * Current working directory, read lazily so process.chdir() is respected.
 */
export declare const getCwd: () => string;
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
export declare const getCacheDir: () => string;
export declare const CACHE_DIR: string;
export declare const DEFAULT_TEST_TIMEOUT = 30000;

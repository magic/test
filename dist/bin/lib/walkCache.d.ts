export type WalkEntry = {
    name: string;
    /** 'file' | 'dir' | 'other' (as seen by fs.stat) */
    type: 'file' | 'dir' | 'other';
    realPath: string;
};
export type WalkDir = {
    /** mtimeMs of the directory when the entry list was recorded */
    mtime: number;
    entries: WalkEntry[];
};
export type WalkCache = {
    /** key: dir relative to test/ ('' for the test/ root) */
    dirs: Record<string, WalkDir>;
};
/**
 * Load the walk cache once per process. A missing or corrupt file yields an
 * empty cache (the walk records a fresh one); the process never fails.
 */
export declare const loadWalkCache: () => Promise<WalkCache>;
/**
 * Cached entry list for a directory, or undefined when absent or stale
 * (caller re-walks). Validation is one stat per directory: the recorded
 * dir mtime must still match.
 */
export declare const getWalkDir: (w: WalkCache, targetDir: string, relDir: string) => Promise<WalkDir | undefined>;
/** Record a freshly walked dir (in-memory only; saveWalkCache persists). */
export declare const recordWalkDir: (w: WalkCache, relDir: string, mtime: number, entries: WalkEntry[]) => void;
/** Fire-and-forget atomic save; failures never affect the run. */
export declare const saveWalkCache: (w: WalkCache) => void;
/** Test hook: drop the in-process state (fresh load next call). */
export declare const resetWalkCacheForTests: () => void;

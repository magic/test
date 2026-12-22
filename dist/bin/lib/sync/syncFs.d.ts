import fs from 'node:fs';
/**
 * Synchronous fs helpers for the registerHooks() loader.
 *
 * The synchronous hooks (module.registerHooks) run in the importing thread
 * and must not return promises — every fs probe they make has to be a
 * node:fs *Sync call. These wrappers keep the hooks free of try/catch
 * noise and mirror the semantics of the async @magic/fs calls they replace
 * (stat-based existence, symlink-following, atomic writes).
 */
/** stat-based existence (directories included, symlinks followed) — matches @magic/fs fs.exists. */
export declare const fileExists: (target: string) => boolean;
export declare const isDirectory: (target: string) => boolean;
export declare const readText: (target: string) => string;
export declare const statOrNull: (target: string) => fs.Stats | null;
export declare const mkdirpSync: (target: string) => void;
/**
 * Atomic write: temp file + rename — the sync twin of writeAtomic in
 * lib/caches/persistentCache.ts (same on-disk contract, same cache files).
 */
export declare const writeTextAtomic: (target: string, content: string) => void;
/** Best-effort removal (ENOENT is fine). */
export declare const removeIfExists: (target: string) => void;

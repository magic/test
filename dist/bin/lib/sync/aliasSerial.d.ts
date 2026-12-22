import type { AliasEntry } from '../../../types.js';
/**
 * Wire format for AliasEntry[] across the bridge worker boundary.
 *
 * The bridge worker imports the user's vite config in its own thread and
 * normalizes `resolve.alias` there (normalizeAlias is pure), then posts the
 * result back. AliasEntry.find can be a RegExp — not structured-cloneable —
 * so regexes travel as { __regex: { source, flags } } and are rehydrated on
 * the main thread.
 */
export type SerializedAliasEntry = {
    find: string | {
        __regex: {
            source: string;
            flags: string;
        };
    };
    replacement: string;
};
export declare const serializeAliasEntries: (entries: AliasEntry[]) => SerializedAliasEntry[];
export declare const rehydrateAliasEntries: (raw: SerializedAliasEntry[] | undefined) => AliasEntry[];

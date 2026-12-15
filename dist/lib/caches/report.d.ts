import { type CacheWalk } from './cap.js';
export interface CacheReport {
    dir: string;
    missing: boolean;
    bytes: number;
    buckets: Record<string, {
        files: number;
        bytes: number;
    }>;
    entries: number;
    svelteVersion: string;
    /** What the manifest recorded, null when there is no manifest. */
    manifestVersion: string | null;
    pipeline: string;
    pipelineCurrent: boolean | 'unknown';
    svelteCurrent: boolean | 'unknown';
    capBytes: number;
    /** Compiled artifacts with no manifest entry and no source on disk. */
    orphans: {
        files: number;
        bytes: number;
    };
    transpileFiles: number;
}
export declare const cacheReport: (preWalked?: CacheWalk) => Promise<CacheReport>;
export declare const formatCacheReport: (r: CacheReport) => string[];
/** Convenience for the CLI: print the report through the logger. */
export declare const printCacheReport: () => Promise<void>;

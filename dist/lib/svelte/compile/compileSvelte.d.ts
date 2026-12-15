import type { CssObject } from '../../../types.js';
import { type SourceVersion } from '../../caches/persistentCache.js';
export interface CompileSvelteReturn {
    js: string;
    css: CssObject | null;
    map?: string;
    /**
     * Identity of the source version this output was compiled from (stat taken
     * before the read, sha256 of the bytes that were read). Hand it to
     * `recordCompile` so a cache entry can never describe a version other than
     * the one whose output it holds — see SourceVersion.
     */
    sourceVersion: SourceVersion;
}
export interface CompileSvelteOptions {
    processImports?: boolean;
}
/**
 * Pure compilation function - caching handled by CacheManager in tsLoader
 * Uses pendingPromises for deduplication
 */
export declare const compileSvelte: (filePath: string, options?: CompileSvelteOptions) => Promise<CompileSvelteReturn>;

/**
 * Shared state + helpers for the svelte-only export compile pipeline.
 * Extracted from src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * Module-level state (memos, in-flight compile map, ALS stores) lives here so
 * the splitter modules (reexport / barrel / transform) share ONE instance per
 * process. Do not duplicate these maps in consumers — dedupe and cycle
 * detection depend on the shared identity.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { LRUCache } from '../../../caches/LRUCache.js';
export declare const resolveAppImport: (importPath: string) => Promise<string | null>;
export declare const resolveRelativeToUrl: (relativePath: string, baseDir: string) => Promise<string | undefined>;
export declare const tmpFileCache: LRUCache<string>;
export declare const compiling: Map<string, Promise<string>>;
export declare const compileStack: AsyncLocalStorage<{
    active: Set<string>;
}>;
export declare const degradedStore: AsyncLocalStorage<{
    hit: boolean;
}>;
export declare const SVELTE_EXPORT_COMPILE_TIMEOUT_MS = 90000;
export declare const withCompileTimeout: <T>(work: Promise<T>, label: string) => Promise<T>;
export declare const reentryOutputPath: (p: string) => string;
export declare const waitForPendingCompile: (pending: Promise<string>, normalized: string) => Promise<string>;

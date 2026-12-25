/**
 * Compile a single export of a svelte-only package/barrel to a temp file.
 *
 * Decomposition (2026-12): this file keeps the compile entry point
 * (compileSvelteOnlyExport / Impl — the cycle-break + pending-dedup core);
 * the strategies live in submodules:
 *   - resolveSvelteOnlyExports/state.ts     — shared memos, ALS stores, timeouts
 *   - resolveSvelteOnlyExports/reexport.ts  — JS re-export rewriting
 *   - resolveSvelteOnlyExports/barrel.ts    — on-demand minimal barrels
 *   - resolveSvelteOnlyExports/transform.ts — test-file transform + disk cache
 *
 * All former exports are re-exported here so consumers (tsLoader,
 * readRecursive, resolveAndCompileImport, tests) keep their import paths.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import fs from '@magic/fs';
import { getCwd } from '../../../constants.js';
import { cacheManager } from '../../caches/cache.js';
import { cache as compileCache } from '../../caches/cache.js';
import { existsCached } from '../../caches/pathCache.js';
import { compileSvelteWithWrite } from './compileSvelteWithWrite.js';
import { ddl, ddlHold, ddlRelease } from './ddl.js';
import { getTempFilePath } from './getTempFilePath.js';
import { handleJsWithSvelteReexports } from './resolveSvelteOnlyExports/reexport.js';
import { compiling, compileStack, reentryOutputPath, tmpFileCache, waitForPendingCompile, } from './resolveSvelteOnlyExports/state.js';
import { writeTempFile } from './tempFiles.js';
// Re-exported for import compatibility (tsLoader, readRecursive, tests)
export { writeTempFile } from './tempFiles.js';
export { buildOnDemandSvelteBarrel } from './resolveSvelteOnlyExports/barrel.js';
export { resolveSvelteOnlyExports } from './resolveSvelteOnlyExports/transform.js';
export const compileSvelteOnlyExport = async (sveltePath, sourceDir, exportNames, importChain) => {
    const normalized = path.resolve(getCwd(), sveltePath);
    const store = compileStack.getStore();
    ddl('compileOnly CALL ' +
        path.basename(normalized) +
        (store
            ? ' S=[' + [...store.active].map(p => p.split('/').pop()).join(',') + ']'
            : ' NOSTORE'));
    if (store && store.active.has(normalized)) {
        ddl('compileOnly CYCLE-BREAK ' + path.basename(normalized));
        return reentryOutputPath(normalized);
    }
    // Chain-based break: the import chain threaded through resolveAndCompileImport
    // proves the file is an ancestor of the current compile, even when the
    // re-entry crossed an async boundary that dropped the compileStack store.
    if (importChain &&
        importChain.some(chainPath => path.resolve(getCwd(), chainPath) === normalized)) {
        ddl('compileOnly CHAIN-CYCLE-BREAK ' + path.basename(normalized));
        return reentryOutputPath(normalized);
    }
    const stack = store ?? { active: new Set() };
    stack.active.add(normalized);
    return compileStack.run(stack, async () => {
        try {
            return await compileSvelteOnlyExportImpl(sveltePath, sourceDir, exportNames);
        }
        finally {
            // True stack semantics: an entry must not survive past its compile, or
            // the active set degrades into a visited set and the CYCLE-BREAK above
            // mis-fires for unrelated siblings.
            stack.active.delete(normalized);
        }
    });
};
const compileSvelteOnlyExportImpl = async (sveltePath, sourceDir, exportNames) => {
    ddl('compileOnly ENTER ' + path.basename(sveltePath));
    if (!sveltePath.endsWith('.js') && !sveltePath.endsWith('.mjs')) {
        if (!(await existsCached(sveltePath))) {
            const svelteJsPath = sveltePath + '.js';
            if (await existsCached(svelteJsPath)) {
                sveltePath = svelteJsPath;
            }
        }
    }
    const content = await fs.readFile(sveltePath, 'utf-8');
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    const cacheKey = `${sveltePath}:${hash}`;
    const cachedTmpFile = tmpFileCache.get(sveltePath);
    if (cachedTmpFile && compileCache.get(cacheKey)) {
        return cachedTmpFile;
    }
    const existing = compiling.get(cacheKey);
    if (existing) {
        ddl('compileOnly PENDING-HIT ' + path.basename(sveltePath));
        ddlHold('compileOnly:' + cacheKey, path.basename(sveltePath));
        try {
            // Bounded wait: an unresolvable pending is a cross-context cycle (the
            // in-flight compile is transitively blocked on us) — fall back to the
            // in-flight compile's temp-file URL instead of hanging forever.
            return await waitForPendingCompile(existing, path.resolve(getCwd(), sveltePath));
        }
        finally {
            ddlRelease('compileOnly:' + cacheKey, path.basename(sveltePath));
        }
    }
    const promise = (async () => {
        try {
            if (sveltePath.endsWith('.js') || sveltePath.endsWith('.mjs')) {
                const processedCode = await handleJsWithSvelteReexports(content, sveltePath, sourceDir, undefined, exportNames);
                const tempFile = await writeTempFile(sveltePath, processedCode);
                compileCache.set(cacheKey, { js: content, css: null, mtime: Date.now() });
                tmpFileCache.set(sveltePath, tempFile);
                return tempFile;
            }
            // Use cacheManager for deduplication and caching
            const cacheResult = await cacheManager.getOrCompile(sveltePath, () => compileSvelteWithWrite(sveltePath));
            // cacheResult may be disk cache which only has { js, css, mtime } without tmpFile
            // Reconstruct tmpFile path the same way compileSvelteWithWrite does
            const tmpFile = cacheResult.tmpFile ?? getTempFilePath(sveltePath);
            compileCache.set(cacheKey, { js: content, css: null, mtime: Date.now() });
            tmpFileCache.set(sveltePath, tmpFile);
            return tmpFile;
        }
        finally {
            compiling.delete(cacheKey);
        }
    })();
    compiling.set(cacheKey, promise);
    return promise;
};
//# sourceMappingURL=resolveSvelteOnlyExports.js.map
import path from 'node:path';
import fs from '@magic/fs';
import is from '@magic/types';
import { getCwd } from '../../../constants.js';
import { barrelCache, pendingPromises } from '../../caches/cache.js';
import { recordCompile } from '../../caches/persistentCache.js';
import { traceStart, traceEnd } from '../../trace/timing.js';
import { adjustSourceMap } from './adjustSourceMap.js';
import { compileSvelte } from './compileSvelte.js';
import { computeRelativePath } from './computeRelativePath.js';
import { ddl, ddlHold, ddlRelease } from './ddl.js';
import { sourceMapCommentFor, writeMapSidecar } from './fileWriter.js';
import { getSvelteExports } from './getSvelteExports.js';
import { getTempFilePath } from './getTempFilePath.js';
import { parallelMap, MAX_CONCURRENT } from './parallelMap.js';
import { processImportsWithEdits } from './processImports.js';
import { writeQueue } from './writeQueue.js';
export const compileBarrel = async (filePath, importChain = [], knownExports) => {
    const id = traceStart(`compileBarrel ${path.basename(filePath)}`);
    try {
        // Check for circular dependency FIRST - must happen before any async operations
        // that might cause other callers to wait on us
        if (importChain.includes(filePath)) {
            const cycle = [...importChain, filePath].join(' → ');
            throw new Error(`Circular dependency detected: ${cycle}\n` +
                `Suggestion: Import Svelte components directly instead of using barrel files.\n` +
                `  Instead of: import { Button } from '$lib/forms'\n` +
                `  Use: import Button from '$lib/forms/Button.svelte'`);
        }
        // Check if another process is already compiling this barrel
        // Wait for it to complete instead of duplicating work
        // Only check pending if not already cached
        const cached = barrelCache.get(filePath);
        if (cached) {
            // Need to re-read the compiled file since we only cache wrapperAbsPath
            try {
                const js = await fs.readFile(cached.wrapperAbsPath, 'utf-8');
                traceEnd(id, 'cache hit');
                return { filePath, js, wrapperAbsPath: cached.wrapperAbsPath };
            }
            catch {
                // File was deleted, continue to recompile. Drop the stale entry
                // FIRST: getSvelteExports serves barrelCache.exports when present,
                // so the recompile below would otherwise trust the deleted wrapper's
                // export list (possibly empty) instead of re-parsing the barrel.
                barrelCache.delete(filePath);
            }
        }
        const pending = pendingPromises.get(`barrel:${filePath}`);
        if (pending) {
            ddl('barrel PENDING-HIT ' + path.basename(filePath));
            ddlHold('barrel:' + filePath, path.basename(filePath));
            try {
                traceEnd(id, 'waiting for pending');
                const result = await pending;
                // Re-read from disk to get the actual JS content
                try {
                    const js = await fs.readFile(result.wrapperAbsPath, 'utf-8');
                    return { filePath, js, wrapperAbsPath: result.wrapperAbsPath };
                }
                catch {
                    // File doesn't exist, continue to recompile
                    pendingPromises.delete(`barrel:${filePath}`);
                }
            }
            finally {
                ddlRelease('barrel:' + filePath, path.basename(filePath));
            }
        }
        const currentChain = [...importChain, filePath];
        // Create promise and store it for other callers to await
        const compilePromise = (async () => {
            try {
                return await compileBarrelImpl(filePath, currentChain, knownExports);
            }
            finally {
                pendingPromises.delete(`barrel:${filePath}`);
                ddlRelease('barrel:' + filePath, path.basename(filePath));
            }
        })();
        pendingPromises.set(`barrel:${filePath}`, compilePromise);
        ddl('barrel SET compile ' + path.basename(filePath));
        const result = await compilePromise;
        traceEnd(id);
        return result;
    }
    catch (error) {
        traceEnd(id, `ERROR: ${error.message}`);
        throw error;
    }
};
const compileBarrelImpl = async (filePath, currentChain, knownExports) => {
    // The caller (resolveAndCompileImport) already walked the export graph to
    // decide this is a barrel — reuse its result instead of walking again.
    const exports = knownExports ?? (await getSvelteExports(filePath));
    if (exports.length === 0) {
        throw new Error(`No Svelte exports found in barrel file: ${filePath}`);
    }
    // Compile exports in parallel with concurrency limit
    const validExports = exports.filter((e) => !is.undefined(e));
    const compiledExports = await parallelMap(validExports, async (exp, i) => {
        const { name, path: sveltePath, isDefaultReexport } = exp;
        ddl('barrel EXPORT ' + name + ' ' + path.basename(sveltePath));
        const compileId = traceStart(`compileBarrel.export[${i + 1}/${validExports.length}] ${name}`);
        const { js, map, sourceVersion } = await compileSvelte(sveltePath);
        const processId = traceStart('processImports');
        const { code: processed, edits } = await processImportsWithEdits(js, sveltePath, currentChain);
        traceEnd(processId);
        traceEnd(compileId);
        const tmpFile = getTempFilePath(sveltePath);
        const tmpFileAbs = path.join(getCwd(), tmpFile);
        // Canonical content for coverage remapping (single owner: fileWriter.ts):
        // the trailing sourceMappingURL comment + .map sidecar, so exports
        // compiled only through the barrel remap to source like mount-path
        // compiles do. The map is translated through the import rewrites so its
        // generated positions describe the file on disk (.plans/COMPONENTS.md,
        // P5).
        const adjustedMap = adjustSourceMap(map, js, processed, edits);
        const canonical = adjustedMap ? processed + sourceMapCommentFor(tmpFileAbs) : processed;
        // Record each export in the persistent cache: the wrapper references
        // these temp files, and without manifest entries every worker would
        // recompile the whole barrel's svelte exports from source. The version
        // comes from the compile above, so the entry can never describe a
        // different version than this artifact (see SourceVersion).
        await recordCompile(sveltePath, canonical, sourceVersion);
        if (adjustedMap) {
            await writeMapSidecar(tmpFileAbs, adjustedMap, sveltePath);
        }
        return {
            name,
            absPath: tmpFileAbs,
            isDefaultReexport,
            content: canonical,
        };
    }, MAX_CONCURRENT);
    // Standard temp location (same naming as getTempFilePath/getCachePath) so
    // the wrapper participates in the persistent compile cache: recordCompile
    // hashes the barrel source and getCachedCompile validates it on reuse.
    const wrapperFile = getTempFilePath(filePath);
    const wrapperAbsPath = path.join(getCwd(), wrapperFile);
    const wrapperTmpDir = path.dirname(wrapperAbsPath);
    const writeId = traceStart('fs.writeFile');
    // Collect all files to write (always write - skip shouldWriteFile check for speed)
    const filesToWrite = compiledExports.map(e => ({
        path: e.absPath,
        content: e.content,
    }));
    // Generate wrapper code
    const wrapperExports = compiledExports
        .map(({ name, absPath, isDefaultReexport }) => {
        if (name.startsWith('type ') || name === '') {
            return null;
        }
        const relative = computeRelativePath(wrapperTmpDir, absPath);
        if (name === 'default') {
            return `export { default } from '${relative}'`;
        }
        if (name.includes(' as ') || isDefaultReexport) {
            const exportedName = name.includes(' as ')
                ? name
                    .split(/\s+as\s+/)
                    .pop()
                    ?.trim()
                : name;
            if (exportedName) {
                return `export { default as ${exportedName} } from '${relative}'`;
            }
        }
        // Non-default exports from compiled .svelte.js files are TypeScript types
        // that get erased at runtime. Only re-export default from Svelte files.
        if (absPath.endsWith('.svelte.js')) {
            return null;
        }
        return `export { ${name} } from '${relative}'`;
    })
        .filter((e) => e !== null);
    const wrapperCode = wrapperExports.join('\n');
    // Always write wrapper
    filesToWrite.push({ path: wrapperAbsPath, content: wrapperCode });
    // Write via the shared queue: batched + atomic rename, so a concurrent
    // reader (a worker importing the wrapper mid-write) never sees a partial
    // file. flushPath makes each file visible before the wrapper URL is
    // returned (the wrapper references the export temp files).
    for (const f of filesToWrite) {
        await writeQueue.write(f.path, f.content);
    }
    await Promise.all(filesToWrite.map(f => writeQueue.flushPath(f.path)));
    traceEnd(writeId);
    barrelCache.set(filePath, { exports, wrapperAbsPath });
    return { filePath, js: wrapperCode, wrapperAbsPath };
};
//# sourceMappingURL=compileBarrel.js.map
/**
 * Compile phase of the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Takes a RESOLVED absolute path (see ./resolve.js) and applies the
 * downstream strategies in order: CSS/asset classification, the env-gated
 * on-demand barrel, the svelte barrel compile, the url passthroughs
 * (non-svelte / missing / circular), and the full svelte compile (cache →
 * compileSvelte → processImports → sourcemap adjust → locked write →
 * persistent record).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from '@magic/fs';
import { getCwd } from '../../../../constants.js';
import { importCache, LRUCache } from '../../../caches/cache.js';
import { existsCached } from '../../../caches/pathCache.js';
import { getCachedCompile, readSource, recordCompile, } from '../../../caches/persistentCache.js';
import { traceStart, traceEnd } from '../../../trace/timing.js';
import { acquireLock } from '../acquireLock.js';
import { adjustSourceMap } from '../adjustSourceMap.js';
import { isAssetFile } from '../assets.js';
import { compileBarrel } from '../compileBarrel.js';
import { compileSvelte } from '../compileSvelte.js';
import { computeRelativePath } from '../computeRelativePath.js';
import { ddl } from '../ddl.js';
import { sourceMapCommentFor, writeMapSidecar } from '../fileWriter.js';
import { getSvelteExports } from '../getSvelteExports.js';
import { getTempFilePath } from '../getTempFilePath.js';
import { isSvelteFile } from '../isSvelteFile.js';
import { processImportsWithEdits } from '../processImports.js';
import { writeQueue } from '../writeQueue.js';
import { maybeOnDemandBarrel } from './svelteOnly.js';
// Plain (non-svelte) files resolve to a source-independent file:// URL.
const plainFileUrlCache = new LRUCache(4096);
/**
 * Version identity of a file whose compile `compileSvelte` did not perform (a
 * barrel wrapper is a function of the barrel's export graph, not of one
 * component). Read-before-record keeps the entry honest: the walk below can
 * take seconds, and stat'ing afterwards would pair the new file's identity
 * with the wrapper compiled from the old export graph.
 */
const sourceVersionOf = async (filePath) => {
    const { version } = await readSource(filePath);
    return version;
};
export const compileResolvedImport = async (ctx, resolvedPath) => {
    const { importPath, sourceDir, sourceFilePath, importChain, code } = ctx;
    // Side-effect asset imports (CSS and friends) have no Node.js equivalent —
    // the browser bundler handles them, tests only need the JS. Drop the import.
    if (/\.(css|scss|sass|less|styl|pcss)$/i.test(resolvedPath)) {
        return { filePath: importPath, js: '', url: null, removeImport: true };
    }
    // Binary asset imports (import favicon from './x.svg'): the module form
    // of an asset is a url string (bundler semantics) — Node's ESM loader
    // rejects the file itself (ERR_UNKNOWN_FILE_EXTENSION). Value imports
    // become `const favicon = '<file url>'` (see processImports).
    if (isAssetFile(resolvedPath)) {
        return { filePath: importPath, js: '', url: null, assetUrl: pathToFileURL(resolvedPath).href };
    }
    // On-demand svelte barrel (env-gated): for a node_modules barrel reached via a
    // relative/bare import (e.g. a package component importing '../icons.js'), load
    // only the touched components instead of the whole sub-barrel graph.
    const onDemand = await maybeOnDemandBarrel(resolvedPath, sourceDir, code, importPath);
    if (onDemand) {
        return { filePath: resolvedPath, js: '', url: onDemand };
    }
    const ext = path.extname(resolvedPath);
    if ((ext === '.ts' || ext === '.js') && (await existsCached(resolvedPath))) {
        const barrelId = traceStart('compileBarrel');
        // Cross-worker / cross-run reuse: a sibling worker (or an earlier run)
        // may have already analyzed this barrel and written the wrapper. The
        // wrapper content is a function of the barrel code alone (it only
        // re-points imports at the per-source temp files, which validate
        // themselves on import), so the barrel file hash is the right key.
        // Skips the multi-second export-graph walk on a hit.
        const persistentBarrel = await getCachedCompile(resolvedPath);
        if (persistentBarrel) {
            traceEnd(barrelId, 'persistent cache hit');
            const sourceTmpFile = getTempFilePath(sourceFilePath);
            const fromDir = path.dirname(sourceTmpFile);
            const wrapperAbs = path.join(getCwd(), getTempFilePath(resolvedPath));
            const relativePath = computeRelativePath(fromDir, wrapperAbs);
            return { filePath: resolvedPath, js: persistentBarrel.js, url: relativePath };
        }
        // The wrapper is a function of the barrel's export graph, so its entry has
        // to describe the barrel version the walk saw — captured before the walk,
        // not stat'd after it (see SourceVersion).
        const barrelVersion = await sourceVersionOf(resolvedPath);
        const exports = await getSvelteExports(resolvedPath);
        if (exports.length > 0) {
            const barrelResult = await compileBarrel(resolvedPath, importChain, exports);
            // Record the wrapper in the persistent cache so sibling workers and
            // future runs skip the export-graph walk entirely.
            await recordCompile(resolvedPath, barrelResult.js, barrelVersion);
            traceEnd(barrelId);
            const sourceTmpFile = getTempFilePath(sourceFilePath);
            const fromDir = path.dirname(sourceTmpFile);
            const relativePath = computeRelativePath(fromDir, barrelResult.wrapperAbsPath);
            return { filePath: resolvedPath, js: barrelResult.js, url: relativePath };
        }
        traceEnd(barrelId);
    }
    if (!isSvelteFile(resolvedPath)) {
        // Use absolute file:// URL for non-Svelte imports to avoid broken relative paths
        // that go through node_modules/.magic-test-cache/
        let absoluteUrl = plainFileUrlCache.get(resolvedPath);
        if (!absoluteUrl) {
            absoluteUrl = pathToFileURL(resolvedPath).href;
            plainFileUrlCache.set(resolvedPath, absoluteUrl);
        }
        return { filePath: resolvedPath, js: '', url: absoluteUrl };
    }
    if (!(await existsCached(resolvedPath))) {
        const absoluteUrl = pathToFileURL(resolvedPath).href;
        return { filePath: resolvedPath, js: '', url: absoluteUrl };
    }
    // Normalize both resolvedPath and chain paths for comparison
    // The resolvedPath is absolute, but chain entries may be relative
    const normalizedResolved = path.resolve(resolvedPath);
    // Also normalize sourceFilePath for comparison (it may be relative)
    const normalizedSource = path.resolve(sourceFilePath);
    // Check if the import resolves to the same file that's doing the importing (circular self-reference)
    // OR if it's in the ancestor chain (already being processed)
    const isCircular = normalizedResolved === normalizedSource ||
        importChain.some(chainPath => {
            const normalizedChain = path.resolve(chainPath);
            return normalizedResolved === normalizedChain;
        });
    if (isCircular) {
        // Use absolute file:// URL for circular imports to avoid broken relative paths
        const absoluteUrl = pathToFileURL(resolvedPath).href;
        return { filePath: resolvedPath, js: '', url: absoluteUrl };
    }
    const tmpFile = getTempFilePath(resolvedPath);
    const tmpFileAbs = path.join(getCwd(), tmpFile);
    ddl('COMPILE-FILE start ' + path.basename(resolvedPath));
    const compileId = traceStart('compile.svelte-file');
    const cached = importCache.get(resolvedPath);
    if (cached) {
        const stats = await fs.stat(resolvedPath);
        // The mtime check only proves the SOURCE is unchanged; the COMPILED file
        // (cached.absPath) can have been deleted out from under us (fixture
        // cleanup, partial cache wipe). Serving a URL to a missing file would
        // break the import, so require the artifact to still exist — a miss
        // here falls through to the disk check (which also verifies existence)
        // and, failing that, recompiles, healing the island.
        if (stats.mtimeMs === cached.mtime &&
            (cached.size === undefined || stats.size === cached.size) &&
            (await fs.exists(cached.absPath))) {
            traceEnd(compileId, 'cache hit');
            const sourceTmpFile = getTempFilePath(sourceFilePath);
            const fromDir = path.dirname(sourceTmpFile);
            const relativePath = computeRelativePath(fromDir, cached.absPath);
            return { filePath: resolvedPath, js: cached.js, url: relativePath };
        }
    }
    // Cross-worker reuse: the persistent cache (manifest + compiled temp file)
    // is shared on disk. If a sibling worker already compiled this file and
    // recorded it, skip the compile + import processing entirely.
    const diskCached = await getCachedCompile(resolvedPath);
    if (diskCached) {
        const stats = await fs.stat(resolvedPath);
        importCache.set(resolvedPath, {
            js: diskCached.js,
            absPath: tmpFileAbs,
            mtime: stats.mtimeMs,
            size: stats.size,
        });
        traceEnd(compileId, 'disk cache hit');
        const sourceTmpFile = getTempFilePath(sourceFilePath);
        const fromDir = path.dirname(sourceTmpFile);
        const relativePath = computeRelativePath(fromDir, tmpFileAbs);
        return { filePath: resolvedPath, js: diskCached.js, url: relativePath };
    }
    const { js, map, sourceVersion } = await compileSvelte(resolvedPath);
    const newChain = [...importChain, resolvedPath];
    const processId = traceStart('processImports');
    const { code: processed, edits } = await processImportsWithEdits(js, resolvedPath, newChain);
    traceEnd(processId);
    // Canonical content: the trailing sourceMappingURL comment (and the .map
    // sidecar written next to the compiled file) are what make V8 coverage
    // remap this component back to its source. The import rewrites above shift
    // the offsets the compiler's map describes, so translate the map through
    // them first (.plans/COMPONENTS.md, P5). Import-path compiles used to
    // persist the raw `processed` code, so components compiled only as
    // dependencies of a mount showed 0% in the report and the polluted state
    // persisted in the cache until it was wiped (single owner: fileWriter.ts).
    const adjustedMap = adjustSourceMap(map, js, processed, edits);
    const canonical = adjustedMap ? processed + sourceMapCommentFor(tmpFileAbs) : processed;
    ddl('COMPILE-FILE done-recursion ' + path.basename(resolvedPath));
    // Lock only around the temp-file write. Holding it across compileSvelte/processImports
    // deadlocks when the recursion re-enters this file (its lock can only release once the
    // recursion that is blocked on the lock completes).
    ddl('COMPILE-FILE lock-wait ' + path.basename(resolvedPath));
    const release = await acquireLock(tmpFile);
    ddl('COMPILE-FILE lock-held ' + path.basename(resolvedPath));
    try {
        const writeId = traceStart('fs.writeFile');
        await writeQueue.write(tmpFile, canonical);
        await writeQueue.flushPath(tmpFile);
        traceEnd(writeId);
    }
    finally {
        release();
    }
    // The version the compile read, not a stat taken now: the compile + import
    // processing above is a window in which a rewrite would otherwise leave the
    // entry (here and in the persistent cache) describing the new file while the
    // artifact is the old one's output.
    const stats = sourceVersion
        ? { mtimeMs: sourceVersion.mtime, size: sourceVersion.size }
        : await fs.stat(resolvedPath);
    importCache.set(resolvedPath, {
        js: canonical,
        absPath: tmpFileAbs,
        mtime: stats.mtimeMs,
        size: stats.size,
    });
    traceEnd(compileId);
    // Map sidecar for coverage remapping (written outside the lock — atomic
    // rename, and it is a separate file the temp-file lock does not cover).
    if (adjustedMap) {
        await writeMapSidecar(tmpFileAbs, adjustedMap, resolvedPath);
    }
    // Record in the persistent cache so sibling workers (same run) and future
    // runs can skip the compile entirely.
    await recordCompile(resolvedPath, canonical, sourceVersion);
    const sourceTmpFile = getTempFilePath(sourceFilePath);
    const fromDir = path.dirname(sourceTmpFile);
    const relativePath = computeRelativePath(fromDir, tmpFileAbs);
    return { filePath: resolvedPath, js: canonical, url: relativePath };
};
//# sourceMappingURL=compile.js.map
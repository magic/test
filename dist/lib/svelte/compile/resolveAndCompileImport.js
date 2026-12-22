import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from '@magic/fs';
import { getCwd } from '../../../constants.js';
import { importCache, pendingPromises, LRUCache } from '../../caches/cache.js';
import { existsCached } from '../../caches/pathCache.js';
import { getCachedCompile, readSource, recordCompile, } from '../../caches/persistentCache.js';
import { tryStat } from '../../fs.js';
import { traceStart, traceEnd } from '../../trace/timing.js';
import { classifyImport } from '../viteConfig/classifyImport.js';
import { resolveAlias } from '../viteConfig/index.js';
import { acquireLock } from './acquireLock.js';
import { adjustSourceMap } from './adjustSourceMap.js';
import { isAssetFile } from './assets.js';
import { extractPureNamedImportsFromCode } from './astParse.js';
import { compileBarrel } from './compileBarrel.js';
import { compileSvelte } from './compileSvelte.js';
import { computeRelativePath } from './computeRelativePath.js';
import { ddl } from './ddl.js';
import { extractNamedImportsFromCode, isSvelteBarrel } from './exportAnalysis.js';
import { sourceMapCommentFor, writeMapSidecar } from './fileWriter.js';
import { getSvelteExports } from './getSvelteExports.js';
import { getTempFilePath } from './getTempFilePath.js';
import { isSvelteFile } from './isSvelteFile.js';
import { resolveFilePath, SHIM_EXTENSION_CANDIDATES } from './pathUtils.js';
import { processImportsWithEdits } from './processImports.js';
import { resolveImportMapSpecifier, findNearestPackageJson } from './resolveImportMap.js';
import { resolvePackageExport } from './resolvePackageExport.js';
import { compileSvelteOnlyExport, buildOnDemandSvelteBarrel } from './resolveSvelteOnlyExports.js';
import { writeQueue } from './writeQueue.js';
// Memo of resolved absolute paths per (specifier, sourceDir). The fs probing
// below (stat/exists/extension candidates/barrel detection) dominates the cost
// of resolving a plain import, and the same specifier is re-resolved from many
// source files in every worker (e.g. util.js ~700x per cold run). Resolution
// is stable for the lifetime of a run (sources don't change while tests run),
// so a per-process memo is safe.
const resolvedPathCache = new LRUCache(4096);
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
// On-demand svelte-barrel loading (env-gated via MAGIC_TEST_LAZY_BARREL=1).
// When enabled, an import that resolves to a node_modules svelte barrel AND whose
// usage is a pure named import where every name resolves to a .svelte file is
// pointed at a MINIMAL barrel containing only the touched components, instead of
// the whole eager graph. node_modules-only; any uncertainty falls back to the
// current (eager) behavior.
const isNodeModulesPath = (p) => p.includes(`${path.sep}node_modules${path.sep}`);
/**
 * Shared svelte-only-package handling for scoped/bare imports: svelte-only
 * packages are stubbed, otherwise the import is pointed at an on-demand
 * minimal barrel (MAGIC_TEST_LAZY_BARREL=1) or the compiled export. Returns
 * null when the resolution is not svelte-only (caller falls through to its
 * plain-package handling).
 */
const resolveSvelteOnlyImport = async (resolved, importPath, sourceDir, importChain, code) => {
    if (!resolved.isSvelteOnly || !resolved.resolvedPath) {
        return null;
    }
    if (resolved.isSvelteOnlyPackage) {
        // Svelte-only package (only has svelte export, no import/node condition):
        // keep the bare import as-is in the compiled output. The runtime loader
        // resolves these through compileSvelteFile (tsLoader's scoped and
        // unscoped svelte-only blocks, .plans/COMPONENTS.md P1). The old stub
        // (`const X = {}`, added in 94fb1c8a before the loader could resolve
        // svelte-only packages) silently replaced the component with an empty
        // object, breaking every test that rendered it (e.g. svelte-easy-crop).
        return {
            filePath: importPath,
            js: '',
            url: null,
            skipProcessing: true,
        };
    }
    let onDemandUrl = null;
    if (process.env.MAGIC_TEST_LAZY_BARREL === '1' && code) {
        const namedImports = extractNamedImportsFromCode(code, importPath);
        if (namedImports.length > 0) {
            onDemandUrl = await buildOnDemandSvelteBarrel(resolved.resolvedPath, sourceDir, namedImports);
        }
    }
    if (onDemandUrl) {
        return { filePath: importPath, js: '', url: onDemandUrl };
    }
    const compiledPath = await compileSvelteOnlyExport(resolved.resolvedPath, sourceDir, undefined, importChain);
    const compiledUrl = pathToFileURL(compiledPath).href;
    return { filePath: importPath, js: '', url: compiledUrl };
};
const maybeOnDemandBarrel = async (entryPath, sourceDir, sourceCode, importPath) => {
    if (process.env.MAGIC_TEST_LAZY_BARREL !== '1') {
        return null;
    }
    if (!entryPath || !isNodeModulesPath(entryPath)) {
        return null;
    }
    const ext = path.extname(entryPath);
    if (ext !== '.js' && ext !== '.mjs') {
        return null;
    }
    if (!(await existsCached(entryPath))) {
        return null;
    }
    if (!(await isSvelteBarrel(entryPath))) {
        return null;
    }
    if (!sourceCode) {
        return null;
    }
    // Only pure named imports (no default/namespace/side-effect) can be safely
    // rewritten to per-export file imports. `sourceCode` is the compiled module
    // source (valid JS) being processed, so its specifiers are authoritative.
    const importedNames = extractPureNamedImportsFromCode(sourceCode, importPath);
    if (!importedNames || importedNames.length === 0) {
        return null;
    }
    try {
        return await buildOnDemandSvelteBarrel(entryPath, sourceDir, importedNames);
    }
    catch {
        return null;
    }
};
export const resolveAndCompileImport = async (importPath, sourceDir, sourceFilePath, importChain = [], code) => {
    const id = traceStart(`resolveAndCompileImport ${importPath.split('/').pop() || importPath}`);
    try {
        return await resolveAndCompileImportImpl(importPath, sourceDir, sourceFilePath, importChain, code);
    }
    finally {
        traceEnd(id);
    }
};
const resolveAndCompileImportImpl = async (importPath, sourceDir, sourceFilePath, importChain = [], code) => {
    // Deduplicate concurrent requests using shared pendingPromises map
    // Include sourceFilePath in dedup key to prevent deadlock when the same file
    // is being resolved from different import contexts (e.g., self-import)
    const dedupKey = `resolve:${importPath}:${sourceDir}:${sourceFilePath}`;
    const pending = pendingPromises.get(dedupKey);
    if (pending) {
        ddl('resolve PENDING-HIT ' + importPath.split('/').pop() || importPath);
        return pending;
    }
    const promise = resolveAndCompileImportImplCore(importPath, sourceDir, sourceFilePath, importChain, code);
    pendingPromises.set(dedupKey, promise);
    try {
        return await promise;
    }
    finally {
        pendingPromises.delete(dedupKey);
    }
};
const resolveAndCompileImportImplCore = async (importPath, sourceDir, sourceFilePath, importChain = [], code) => {
    const resolveKey = `${importPath}\u0000${sourceDir}`;
    const memoized = resolvedPathCache.get(resolveKey);
    let resolvedPath;
    if (memoized === undefined) {
        const importType = classifyImport(importPath);
        // Resolve "#-prefixed" imports against the importing file's own package
        // scope (nearest package.json), matching Node's ESM semantics for
        // import-map specifiers (e.g. "#lib/*": "./src/lib/*").
        if (importPath.startsWith('#')) {
            const pkgJsonPath = await findNearestPackageJson(path.resolve(sourceFilePath));
            const importMapPath = await resolveImportMapSpecifier(importPath, pkgJsonPath);
            if (importMapPath) {
                resolvedPath = importMapPath;
            }
        }
        // Direct handling of $app imports - resolve to shims
        if (importPath.startsWith('$app')) {
            if (process.env.MAGIC_TEST_DEBUG) {
                console.error('[resolveAndCompileImport] $app import:', importPath);
            }
            const shimsDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'shims', '$app');
            const shimPath = path.join(shimsDir, importPath.slice(5));
            const candidate = await resolveFilePath(shimPath, SHIM_EXTENSION_CANDIDATES);
            if (candidate) {
                return { filePath: importPath, js: '', url: candidate };
            }
        }
        if (importPath === 'svelte') {
            const svelteClient = path.resolve(getCwd(), 'node_modules/svelte/src/index-client.js');
            if (await existsCached(svelteClient)) {
                const sourceTmpFile = getTempFilePath(sourceFilePath);
                const fromDir = path.dirname(sourceTmpFile);
                const relativePath = computeRelativePath(fromDir, svelteClient);
                return { filePath: importPath, js: '', url: relativePath };
            }
        }
        if (importType === 'scoped') {
            // If we already resolved via package.json imports handling, skip package resolution
            if (!resolvedPath) {
                const scopedId = traceStart('resolve.scoped');
                if (importPath.startsWith('@magic/')) {
                    traceEnd(scopedId);
                    return { filePath: importPath, js: '', url: null, skipProcessing: true };
                }
                const resolved = await resolvePackageExport(importPath, sourceDir);
                traceEnd(scopedId);
                const svelteOnly = await resolveSvelteOnlyImport(resolved, importPath, sourceDir, importChain, code);
                if (svelteOnly) {
                    return svelteOnly;
                }
                const onDemandScoped = await maybeOnDemandBarrel(resolved.resolvedPath ?? null, sourceDir, code, importPath);
                if (onDemandScoped) {
                    return { filePath: importPath, js: '', url: onDemandScoped };
                }
                return { filePath: importPath, js: '', url: null, skipProcessing: true };
            }
        }
        if (importType === 'bare') {
            // If we already resolved via package.json imports handling, skip package resolution
            if (!resolvedPath) {
                const bareId = traceStart('resolve.bare');
                const resolved = await resolvePackageExport(importPath, sourceDir);
                const svelteOnly = await resolveSvelteOnlyImport(resolved, importPath, sourceDir, importChain, code);
                if (svelteOnly) {
                    traceEnd(bareId);
                    return svelteOnly;
                }
                if (resolved.resolvedPath && !resolved.isSvelteOnly) {
                    const sourceTmpFile = getTempFilePath(sourceFilePath);
                    const fromDir = path.dirname(sourceTmpFile);
                    const relativePath = computeRelativePath(fromDir, resolved.resolvedPath);
                    traceEnd(bareId);
                    return { filePath: importPath, js: '', url: relativePath };
                }
                traceEnd(bareId);
                return { filePath: importPath, js: '', url: null, skipProcessing: true };
            }
        }
        if (importType === 'vite-alias') {
            const aliasId = traceStart('resolve.vite-alias');
            const aliasResolved = await resolveAlias(importPath, sourceFilePath, { includeShims: true });
            if (aliasResolved) {
                resolvedPath = aliasResolved;
            }
            traceEnd(aliasId);
            if (!aliasResolved) {
                return { filePath: importPath, js: '', url: null, skipProcessing: true };
            }
        }
        else {
            const aliasResolved = await resolveAlias(importPath, sourceFilePath);
            if (aliasResolved) {
                resolvedPath = aliasResolved;
            }
            else if (!resolvedPath) {
                resolvedPath = path.resolve(sourceDir, importPath);
            }
        }
        if (!resolvedPath) {
            return { filePath: importPath, js: '', url: null, skipProcessing: true };
        }
        if (!path.extname(resolvedPath)) {
            const withExt = await resolveFilePath(resolvedPath);
            if (withExt) {
                resolvedPath = withExt;
            }
        }
        else if (resolvedPath.endsWith('.js')) {
            const tsPath = resolvedPath.slice(0, -3) + '.ts';
            if (await existsCached(tsPath)) {
                resolvedPath = tsPath;
            }
        }
        else if (resolvedPath.endsWith('.svelte')) {
            if (!(await existsCached(resolvedPath))) {
                const svelteJsPath = resolvedPath + '.js';
                if (await existsCached(svelteJsPath)) {
                    resolvedPath = svelteJsPath;
                }
            }
        }
        const pathStats = await tryStat(resolvedPath);
        if (pathStats?.isDirectory()) {
            const importFileName = path.basename(importPath);
            const possibleFile = path.join(resolvedPath, importFileName);
            const withSvelte = possibleFile.endsWith('.svelte') ? possibleFile : possibleFile + '.svelte';
            if (await existsCached(withSvelte)) {
                resolvedPath = withSvelte;
            }
            else if (importPath.includes('/')) {
                const fileName = importPath.split('/').pop() ?? '';
                const directCandidate = path.join(resolvedPath, fileName);
                if (await existsCached(directCandidate)) {
                    resolvedPath = directCandidate;
                }
            }
            if (pathStats?.isDirectory()) {
                const siblingFile = path.join(path.dirname(resolvedPath), importFileName + '.js');
                if (await existsCached(siblingFile)) {
                    resolvedPath = siblingFile;
                }
                else {
                    const indexPath = path.join(resolvedPath, 'index.js');
                    if (await existsCached(indexPath)) {
                        resolvedPath = indexPath;
                    }
                }
            }
        }
        if (!(await existsCached(resolvedPath))) {
            // Parallel existence checks
            const checks = [
                { path: resolvedPath + '.svelte', result: resolvedPath + '.svelte' },
                {
                    path: path.join(resolvedPath, 'index.svelte'),
                    result: path.join(resolvedPath, 'index.svelte'),
                },
            ];
            if (!path.extname(resolvedPath) && !resolvedPath.includes('.')) {
                const sourceDirName = path.dirname(sourceFilePath);
                const possiblePath = path.join(sourceDirName, importPath.replace(/^\.\//, ''));
                checks.push({ path: possiblePath, result: possiblePath });
            }
            const results = await Promise.all(checks.map(c => fs.exists(c.path).then(exists => (exists ? c.result : null))));
            const found = results.find(r => r !== null);
            if (found) {
                resolvedPath = found;
            }
        }
        // Fallback: if file doesn't exist and is inside node_modules, try dist/ prefix
        if (!(await existsCached(resolvedPath)) && resolvedPath.includes('node_modules')) {
            const nodeModulesIdx = resolvedPath.indexOf('node_modules');
            const afterNodeModules = resolvedPath.slice(nodeModulesIdx + 'node_modules'.length + 1);
            const parts = afterNodeModules.split('/').filter(Boolean);
            if (parts.length >= 2 && parts[0] && parts[1]) {
                const isScoped = parts[0].startsWith('@');
                const pkgPath = isScoped
                    ? `node_modules/${parts[0]}/${parts[1]}`
                    : `node_modules/${parts[0]}`;
                const relPath = isScoped ? parts.slice(2).join('/') : parts.slice(1).join('/');
                const distCandidate = path.join(process.cwd(), pkgPath, 'dist', relPath);
                if (await existsCached(distCandidate)) {
                    resolvedPath = distCandidate;
                }
            }
        }
        resolvedPathCache.set(resolveKey, resolvedPath ?? null);
    }
    else {
        resolvedPath = memoized ?? undefined;
    }
    if (!resolvedPath) {
        return { filePath: importPath, js: '', url: null, skipProcessing: true };
    }
    // Side-effect asset imports (CSS and friends) have no Node.js equivalent —
    // the browser bundler handles them, tests only need the JS. Drop the import.
    if (resolvedPath && /\.(css|scss|sass|less|styl|pcss)$/i.test(resolvedPath)) {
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
//# sourceMappingURL=resolveAndCompileImport.js.map
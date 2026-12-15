import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from '@magic/fs';
import { getCwd, CACHE_DIR } from '../../../constants.js';
import { fileIdentity, getCachedCompile, recordCompile } from '../../caches/persistentCache.js';
import { traceStart, traceEnd } from '../../trace/timing.js';
import { extractImportsSync } from './astParse.js';
import { compileSvelte } from './compileSvelte.js';
import { writeCompiledFile } from './fileWriter.js';
import { getTempFilePath } from './getTempFilePath.js';
import { processImports } from './processImports.js';
import { transformForNode } from './transformForNode.js';
/**
 * The single compile entry point for .svelte sources.
 *
 * CACHE-AWARE (P0-1): when the persistent cache holds a valid entry for this
 * source (the entry hash always re-checked against the source bytes) and the
 * compiled island is intact (see compiledImportsExist), the already compiled
 * file is served as-is — no svelte compile, no processImports, no transform,
 * no rewrites, no manifest update. This is what makes repeated mounts of the
 * same component (every component test), worker prewarming and the
 * main-thread prewarm cheap instead of N× redundant compiles.
 *
 * The returned `js` is the canonical file content (including the
 * sourceMappingURL line) in BOTH the hit and miss cases, so callers see
 * identical shapes regardless of cache state.
 *
 * The css sidecar (written next to the compiled file on miss) keeps the
 * public `css` TestContext field correct on hits — the manifest stores JS
 * only.
 *
 * MAGIC_TEST_COMPILE_CACHE=0 restores the old always-recompile behavior
 * (kill switch for downstream rollback).
 */
// CSS sidecar location for a compiled source (next to its compiled file).
const cssSidecarPath = (resolvedPath) => `${getTempFilePath(resolvedPath)}.css.json`;
const readCssSidecar = async (resolvedPath) => {
    try {
        const raw = await fs.readFile(cssSidecarPath(resolvedPath), 'utf-8');
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
};
/**
 * A cached compile is a self-contained "island": its import statements point
 * at the COMPILED temp files of its dependencies (written by processImports),
 * not at the sources. If something deleted those sibling artifacts (a test
 * cleaning up a fixture directory, a partial cache cleanup) while the source
 * and the manifest entry survived, the stale compiled parent still passes
 * the hash check but its import targets are gone. Verify that every relative
 * import target still exists before serving a hit; a missing target means a
 * recompile (which rewrites the parent AND re-records its deps, healing the
 * island). Bare/node: specifiers resolve to node_modules and are not checked.
 */
const islandTargetPath = (src, dir, cacheRoot) => {
    if (src.startsWith('file://')) {
        // Absolute cache reference: a node_modules_processed mirror or a
        // compiled sibling .svelte.js. These used to be skipped (only relative
        // imports were checked), so wiping the mirror while the compiled file
        // survived left a permanently broken island — every mount of the
        // component failed with ERR_MODULE_NOT_FOUND and never re-healed, since
        // the source (and its manifest entry) was unchanged. Validate any
        // file:// target that lands inside CACHE_DIR; targets outside it (the
        // tool's own shims/dist) keep the old skip behavior.
        const resolved = fileURLToPath(src.split('?')[0]);
        return resolved.startsWith(cacheRoot + path.sep) ? resolved : null;
    }
    if (src.startsWith('.')) {
        return path.resolve(dir, src.split('?')[0]);
    }
    return null;
};
/** All cache-dir import targets of a compiled file, in source order. */
const islandTargets = (js, compiledFileAbs) => {
    const dir = path.dirname(compiledFileAbs);
    const cacheRoot = path.join(getCwd(), CACHE_DIR);
    const targets = [];
    for (const imp of extractImportsSync(js)) {
        if (!imp.source) {
            continue;
        }
        const target = islandTargetPath(imp.source, dir, cacheRoot);
        if (target) {
            targets.push(target);
        }
    }
    /*
     * The source map is part of the island too. V8 coverage remaps through it:
     * when it is gone (a partial wipe, a failed sidecar write) the component
     * still hits the cache, imports resolve, every test passes — and its coverage
     * silently reads 0%, which is exactly the state that used to persist "until
     * the cache was wiped". Requiring it here turns that into the existing
     * recompile-and-heal path.
     *
     * The css sidecar is deliberately NOT checked: it is optional by design
     * (components without styles have none) and css is advisory.
     */
    if (js.includes('sourceMappingURL=')) {
        targets.push(`${compiledFileAbs}.map`);
    }
    return targets;
};
const compiledImportsExist = async (targets) => {
    // One parallel round instead of N sequential syscalls: the island check
    // runs on EVERY cache hit, and the sequential version was the dominant
    // cost of the hot path (measured: p50 8.8ms / p90 36ms per hit, and
    // seconds under machine load).
    if (targets.length === 0) {
        return true;
    }
    const exists = await Promise.all(targets.map(t => fs.exists(t).catch(() => false)));
    return exists.every(Boolean);
};
/**
 * Process-local memo of the cache-HIT path, keyed by source path and
 * versioned by the source file's identity (fileIdentity: dev/ino/ctime/mtime/
 * size). A memo only ever
 * short-circuits the manifest lookup, the compiled-file read and the css
 * sidecar read — the island target check still runs on every memo hit
 * (parallel exists), so stale-island self-healing and mid-run source
 * deletion behave exactly as without the memo. A deleted source fails the
 * stat and invalidates the entry. Bounded: a full memo is cleared, not
 * grown — the worst case is one extra disk round for recently seen files.
 */
const HIT_MEMO_CAP = 512;
const hitMemo = new Map();
/**
 * Resolve the cache-hit entry for a source: memo fast path (source identity
 * unchanged since the last validated hit → reuse js/css/targets, skipping
 * the manifest stat, the compiled-file read and the css sidecar read),
 * else the full persistent-cache validation. The island target check is NOT
 * done here — it still runs on every call (parallel exists) so stale-island
 * self-healing and mid-run source deletion behave exactly as without the
 * memo. Returns null on a cache miss.
 */
const getHitEntry = async (resolvedPath, tmpFileAbs) => {
    const previous = hitMemo.get(resolvedPath);
    if (previous) {
        try {
            const st = await fs.stat(resolvedPath);
            /*
             * The memo short-circuits getCachedCompile, so it is the one place a
             * stale hit could bypass the source hash entirely. Keying it on
             * (mtime, size) alone left exactly that hole: an mtime-preserving
             * rewrite reproduces the pair. `fileIdentity` adds the inode and ctime,
             * which userspace cannot set — the same rule the hash memo uses.
             */
            if (fileIdentity(st) === previous.identity) {
                return previous;
            }
        }
        catch {
            // source deleted since the memo — full revalidation below
        }
        hitMemo.delete(resolvedPath);
    }
    const cached = await getCachedCompile(resolvedPath);
    if (!cached) {
        return null;
    }
    const js = cached.js;
    const css = await readCssSidecar(resolvedPath);
    const targets = islandTargets(js, tmpFileAbs);
    const entry = { identity: '', js, css, targets };
    try {
        const st = await fs.stat(resolvedPath);
        entry.identity = fileIdentity(st);
        if (hitMemo.size >= HIT_MEMO_CAP) {
            hitMemo.clear();
        }
        hitMemo.set(resolvedPath, entry);
    }
    catch {
        // stat failed — serve this hit, just don't memo it
    }
    return entry;
};
export const compileSvelteWithWrite = async (filePath) => {
    const id = traceStart(`compileSvelteWithWrite ${path.basename(filePath)}`);
    const resolvedPath = path.isAbsolute(filePath) ? filePath : path.resolve(getCwd(), filePath);
    const tmpFile = getTempFilePath(resolvedPath);
    const tmpFileAbs = path.resolve(getCwd(), tmpFile);
    const compileFresh = async (forceImports = false) => {
        const { js, css, map, sourceVersion } = await compileSvelte(filePath);
        // Transform imports (resolves $app/*, $lib/*, etc.)
        const processId = traceStart('processImports');
        const code = await processImports(js, filePath, [], forceImports);
        traceEnd(processId);
        // Node.js compatibility transforms
        const transformId = traceStart('transformForNode');
        const transformedCode = transformForNode(code, filePath);
        traceEnd(transformId);
        const canonical = transformedCode + `//# sourceMappingURL=${path.basename(tmpFileAbs)}.map\n`;
        const { tmpFile: writtenTmpFile, importUrl } = await writeCompiledFile(tmpFile, canonical, map, true, resolvedPath);
        // Record in the persistent cache so test workers hit the compiled file
        // (hash-validated) instead of recompiling the app component per worker.
        // This is the SINGLE owner of the cache entry: cacheManager must not
        // record again (the old double-record also stripped the sourceMappingURL
        // line from the persisted file, breaking V8 coverage remapping).
        //
        // The version comes from the compile, not from a stat here: everything
        // between reading the source and this call (processImports, the transform,
        // the .map sidecar, the artifact write) is a window in which an editor save
        // or a `cp` would otherwise leave this entry describing the new file while
        // the artifact below is the old one's output.
        await recordCompile(resolvedPath, canonical, sourceVersion);
        // Persist css next to the compiled file so cache hits can return the
        // same css object a miss would (public TestContext.css field).
        // Note: this write happens AFTER recordCompile, so a concurrent cache
        // hit can observe the manifest entry one tick before the sidecar lands
        // and get css: null once — acceptable (css is advisory in tests), and
        // the next miss rewrites it deterministically.
        if (css) {
            try {
                await fs.writeFile(cssSidecarPath(resolvedPath), JSON.stringify(css));
            }
            catch {
                // sidecar is best-effort; a failed write degrades css to null on
                // hits but never breaks the compile itself
            }
        }
        else {
            // Drop a stale sidecar from a previous compile of a version of this
            // file that had styles.
            try {
                await fs.unlink(cssSidecarPath(resolvedPath));
            }
            catch {
                // no sidecar — nothing to do
            }
        }
        return { js: canonical, css, tmpFile: writtenTmpFile, importUrl };
    };
    try {
        if (process.env.MAGIC_TEST_COMPILE_CACHE !== '0') {
            const entry = await getHitEntry(resolvedPath, tmpFileAbs);
            if (entry) {
                if (await compiledImportsExist(entry.targets)) {
                    traceEnd(id, 'cached [persistent]');
                    return {
                        js: entry.js,
                        css: entry.css,
                        tmpFile,
                        importUrl: pathToFileURL(tmpFileAbs).href,
                    };
                }
                // Valid entry, but a compiled import target is missing (sibling
                // artifacts deleted out from under the island) — recompile, which
                // rewrites the parent and re-records its deps. forceImports: the
                // processImports result cache would otherwise return the SAME cached
                // rewrite (source code unchanged) that still points at the deleted
                // artifacts — bypassing it is what actually re-resolves the deps.
                traceEnd(id, 'stale island, recompiling');
                const result = await compileFresh(true);
                hitMemo.delete(resolvedPath);
                return result;
            }
        }
        const result = await compileFresh();
        hitMemo.delete(resolvedPath);
        return result;
    }
    catch (e) {
        traceEnd(id, `ERROR: ${e.message}`);
        throw e;
    }
};
//# sourceMappingURL=compileSvelteWithWrite.js.map
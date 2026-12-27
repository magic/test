import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { pendingPromises, packageExportCache, } from '../../caches/cache.js';
import { LRUCache } from '../../caches/LRUCache.js';
import { existsCached } from '../../caches/pathCache.js';
import { isObj } from '../../guards.js';
import { traceStart, traceEnd } from '../../trace/timing.js';
import { ddlHold, ddlRelease } from './ddl.js';
// Combined LRU cache for file scanning operations (boolean results)
// Keys prefixed: 'reexports:' or 'exportstar:'
const fileScanCache = new LRUCache(500);
// Cache for package resolution paths (nodeModulesPath per package, LRU for memory safety)
const nodeModulesPathCache = new LRUCache(100);
// Skip pattern regex (faster than array.some)
import { hasSvelteRunes, isSvelteCompiled, hasSvelteReexports, getExportStarTargets, getExportNamedTargets, } from './astParse.js';
import { isSkipPattern, FALLBACK_CANDIDATES } from './pathUtils.js';
const getPackageName = (spec) => {
    const parts = spec.split('/');
    if (spec.startsWith('@')) {
        if (parts.length < 2) {
            return null;
        }
        return { name: parts.slice(0, 2).join('/'), subpath: parts.slice(2).join('/') };
    }
    const name = parts[0];
    if (!name) {
        return null;
    }
    return { name, subpath: parts.slice(1).join('/') };
};
const tryResolvePath = async (basePath, ...candidates) => {
    // Build all potential paths upfront (JS + MJS variants)
    const paths = [];
    for (const candidate of candidates) {
        paths.push(path.join(basePath, candidate));
        if (candidate.endsWith('.js') && !candidate.endsWith('.mjs')) {
            paths.push(path.join(basePath, candidate.slice(0, -3) + '.mjs'));
        }
    }
    // Check all in parallel
    const results = await Promise.all(paths.map(p => fs.exists(p).then(exists => (exists ? p : null))));
    return results.find(r => r !== null) ?? null;
};
const hasSvelteReExports = async (filePath, visited, _content) => {
    if (!filePath.endsWith('.js') && !filePath.endsWith('.mjs')) {
        return false;
    }
    visited ??= new Set();
    if (visited.has(filePath)) {
        return false;
    }
    visited.add(filePath);
    // Check cache first
    const cached = fileScanCache.get(`reexports:${filePath}`);
    if (cached !== undefined) {
        return cached;
    }
    // Read content once, reuse it
    const content = _content ?? (await fs.readFile(filePath, 'utf-8').catch(() => null));
    if (!content) {
        fileScanCache.set(`reexports:${filePath}`, false);
        return false;
    }
    // If file has Svelte compiler output pattern, it's already compiled
    if (isSvelteCompiled(content)) {
        fileScanCache.set(`reexports:${filePath}`, false);
        return false;
    }
    // Check for direct re-exports from .svelte files using AST
    if (hasSvelteReexports(content)) {
        fileScanCache.set(`reexports:${filePath}`, true);
        return true;
    }
    if (hasSvelteRunes(content)) {
        fileScanCache.set(`reexports:${filePath}`, true);
        return true;
    }
    const dir = path.dirname(filePath);
    // Check export * from targets
    const exportStarTargets = getExportStarTargets(content);
    for (const reexportPath of exportStarTargets) {
        const resolved = path.resolve(dir, reexportPath);
        if (resolved.endsWith('.svelte') || resolved.endsWith('.svelte.js')) {
            fileScanCache.set(`reexports:${filePath}`, true);
            return true;
        }
        if ((resolved.endsWith('.js') || resolved.endsWith('.mjs')) &&
            (await hasSvelteReExports(resolved, visited))) {
            fileScanCache.set(`reexports:${filePath}`, true);
            return true;
        }
    }
    // Check export { x } from targets
    const exportNamedTargets = getExportNamedTargets(content);
    for (const reexportPath of exportNamedTargets) {
        const resolved = path.resolve(dir, reexportPath);
        if (resolved.endsWith('.svelte.js')) {
            fileScanCache.set(`reexports:${filePath}`, true);
            return true;
        }
        if ((resolved.endsWith('.js') || resolved.endsWith('.mjs')) &&
            (await hasSvelteReExports(resolved, visited))) {
            fileScanCache.set(`reexports:${filePath}`, true);
            return true;
        }
    }
    fileScanCache.set(`reexports:${filePath}`, false);
    return false;
};
const hasExportStarToSvelte = async (filePath, visited, _content) => {
    if (!filePath.endsWith('.js') && !filePath.endsWith('.mjs')) {
        return false;
    }
    visited ??= new Set();
    if (visited.has(filePath)) {
        return false;
    }
    visited.add(filePath);
    // Check cache first
    const cached = fileScanCache.get(`exportstar:${filePath}`);
    if (cached !== undefined) {
        return cached;
    }
    // Read content once, reuse it
    const content = _content ?? (await fs.readFile(filePath, 'utf-8').catch(() => null));
    if (!content) {
        fileScanCache.set(`exportstar:${filePath}`, false);
        return false;
    }
    // If file has Svelte compiler output, it's already compiled
    if (isSvelteCompiled(content)) {
        fileScanCache.set(`exportstar:${filePath}`, false);
        return false;
    }
    const dir = path.dirname(filePath);
    const exportStarTargets = getExportStarTargets(content);
    for (const reexportPath of exportStarTargets) {
        const resolved = path.resolve(dir, reexportPath);
        if (resolved.endsWith('.svelte')) {
            fileScanCache.set(`exportstar:${filePath}`, true);
            return true;
        }
        if (resolved.endsWith('.js') || resolved.endsWith('.mjs')) {
            if (await hasExportStarToSvelte(resolved, visited)) {
                fileScanCache.set(`exportstar:${filePath}`, true);
                return true;
            }
            if (await hasSvelteReExports(resolved)) {
                fileScanCache.set(`exportstar:${filePath}`, true);
                return true;
            }
        }
    }
    fileScanCache.set(`exportstar:${filePath}`, false);
    return false;
};
/*
 * NOTE: the condition lists in THIS module are deliberately different from
 * the svelte-only gate in bin/lib/tsLoader.ts (SERVER_SIDE_CONDITIONS).
 * This resolver picks a JS entry for re-export analysis ("which entry do the
 * bundled re-exports come from?"), so bundler conditions (module, browser)
 * name real JS entries and count as server-safe here. The tsLoader gate
 * answers the RESOLUTION verdict ("can Node load this package at all?"),
 * where only Node's own conditions (import/node/require/default) disqualify
 * the svelte hijack. Do not "unify" the two lists without re-reading both
 * call sites — they answer different questions.
 */
const hasOnlySvelteCondition = (conditions) => {
    const allKeys = Object.keys(conditions);
    const nonSvelteKeys = allKeys.filter(k => k !== 'svelte' && k !== 'types' && k !== 'default');
    return nonSvelteKeys.length === 0 && 'svelte' in conditions;
};
/**
 * The first STRING value among `keys` of a conditions object (a parsed
 * package.json exports entry). Non-string values are skipped, never fatal.
 */
const conditionString = (v, ...keys) => {
    if (!isObj(v)) {
        return undefined;
    }
    for (const key of keys) {
        const value = v[key];
        if (is.string(value)) {
            return value;
        }
    }
    return undefined;
};
export const resolvePackageExport = async (pkgSpec, sourceDir) => {
    // Fast skip check
    if (isSkipPattern(pkgSpec)) {
        return { resolvedPath: null, isSvelteOnly: false };
    }
    const pkgName = getPackageName(pkgSpec);
    if (!pkgName) {
        return { resolvedPath: null, isSvelteOnly: false };
    }
    const id = traceStart(`resolvePackageExport ${pkgSpec}`);
    const cacheKey = `pkg:${pkgSpec}:${sourceDir}`;
    // Check cache first
    const cached = packageExportCache.get(cacheKey);
    if (cached) {
        traceEnd(id, 'cache hit');
        return cached;
    }
    // Check deduplication (using shared pendingPromises)
    const pending = pendingPromises.get(cacheKey);
    if (pending) {
        ddlHold('pkg:' + cacheKey, pkgSpec);
        try {
            traceEnd(id, 'dedup');
            return await pending;
        }
        finally {
            ddlRelease('pkg:' + cacheKey, pkgSpec);
        }
    }
    const promise = resolvePackageExportImpl(pkgSpec, sourceDir, pkgName);
    pendingPromises.set(cacheKey, promise);
    try {
        const result = await promise;
        packageExportCache.set(cacheKey, result);
        return result;
    }
    finally {
        pendingPromises.delete(cacheKey);
    }
};
const resolvePackageExportImpl = async (_pkgSpec, sourceDir, pkgName) => {
    let nodeModulesPath;
    // Use cached nodeModulesPath if available
    const cachedNodeModules = nodeModulesPathCache.get(pkgName.name);
    if (cachedNodeModules) {
        nodeModulesPath = cachedNodeModules;
    }
    else {
        // Use require.resolve with paths from sourceDir
        try {
            const require_ = createRequire(pathToFileURL(sourceDir + '/'));
            const resolved = require_.resolve(pkgName.name);
            nodeModulesPath = path.dirname(resolved);
        }
        catch {
            nodeModulesPath = path.join(process.cwd(), 'node_modules', pkgName.name);
        }
        // Cache for future calls
        nodeModulesPathCache.set(pkgName.name, nodeModulesPath);
    }
    let pkgPath = path.join(nodeModulesPath, 'package.json');
    if (!(await existsCached(pkgPath))) {
        // Collect all potential package.json paths up the tree
        const candidates = [];
        let current = nodeModulesPath;
        while (current !== path.dirname(current)) {
            candidates.push({ dir: current, pkgPath: path.join(current, 'package.json') });
            current = path.dirname(current);
        }
        // Check all paths in parallel
        const results = await Promise.all(candidates.map(c => existsCached(c.pkgPath).then(exists => ({ ...c, exists }))));
        const found = results.find(r => r.exists);
        if (found) {
            pkgPath = found.pkgPath;
            nodeModulesPath = found.dir;
        }
    }
    if (!(await existsCached(pkgPath))) {
        return { resolvedPath: null, isSvelteOnly: false };
    }
    let pkg;
    try {
        pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
    }
    catch (e) {
        log.warn('Failed to parse package.json:', pkgPath, is.error(e) ? e.message : String(e));
        return { resolvedPath: null, isSvelteOnly: false };
    }
    const subpath = pkgName.subpath;
    const exports = pkg.exports;
    let result = { resolvedPath: null, isSvelteOnly: false };
    if (!exports) {
        const resolved = await tryResolvePath(nodeModulesPath, ...FALLBACK_CANDIDATES);
        result = { resolvedPath: resolved, isSvelteOnly: false };
    }
    else if (is.string(exports)) {
        const resolved = await tryResolvePath(nodeModulesPath, exports);
        result = { resolvedPath: resolved, isSvelteOnly: false };
    }
    else if (subpath && isObj(exports)) {
        const subExport = exports[`./${subpath}`] ?? exports[`./${subpath}.js`];
        if (subExport) {
            if (is.string(subExport)) {
                const resolved = await tryResolvePath(nodeModulesPath, subExport);
                result = { resolvedPath: resolved, isSvelteOnly: resolved?.endsWith('.svelte') ?? false };
            }
            else if (isObj(subExport)) {
                const conditions = subExport;
                const hasImport = 'import' in conditions || 'node' in conditions || 'module' in conditions;
                if (hasImport) {
                    result = { resolvedPath: null, isSvelteOnly: false };
                }
                else {
                    const sveltePath = conditions.svelte;
                    if (sveltePath && is.string(sveltePath)) {
                        const resolved = await tryResolvePath(nodeModulesPath, sveltePath);
                        result = { resolvedPath: resolved, isSvelteOnly: true };
                    }
                    else {
                        const fallbackCandidates = ['./lib/' + subpath, './' + subpath, subpath];
                        const resolved = await tryResolvePath(nodeModulesPath, ...fallbackCandidates);
                        result = {
                            resolvedPath: resolved,
                            isSvelteOnly: resolved?.endsWith('.svelte') ?? false,
                        };
                    }
                }
            }
            else {
                const fallbackCandidates = ['./lib/' + subpath, './' + subpath, subpath];
                const resolved = await tryResolvePath(nodeModulesPath, ...fallbackCandidates);
                result = { resolvedPath: resolved, isSvelteOnly: resolved?.endsWith('.svelte') ?? false };
            }
        }
        else {
            const fallbackCandidates = ['./lib/' + subpath, './' + subpath, subpath];
            const resolved = await tryResolvePath(nodeModulesPath, ...fallbackCandidates);
            result = { resolvedPath: resolved, isSvelteOnly: resolved?.endsWith('.svelte') ?? false };
        }
    }
    else if (isObj(exports)) {
        const rootExport = exports['.'];
        if (!rootExport) {
            return { resolvedPath: null, isSvelteOnly: false };
        }
        if (is.string(rootExport)) {
            const resolved = await tryResolvePath(nodeModulesPath, rootExport);
            result = { resolvedPath: resolved, isSvelteOnly: resolved?.endsWith('.svelte') ?? false };
        }
        else if (is.object(rootExport) && rootExport !== null) {
            const conditions = rootExport;
            const hasNonSvelteCondition = ['import', 'node', 'module', 'require', 'default'].some(c => c in conditions && c !== 'svelte' && c !== 'types');
            const packageHasOnlySvelteCondition = hasOnlySvelteCondition(conditions);
            if (hasNonSvelteCondition) {
                // First TRUTHY condition wins (the || chain), then it must be a string.
                const importPath = conditions.import || conditions.module || conditions.default;
                if (importPath && is.string(importPath)) {
                    const resolved = await tryResolvePath(nodeModulesPath, importPath);
                    if (resolved) {
                        const svelteReExports = await hasSvelteReExports(resolved);
                        if (svelteReExports || (await hasExportStarToSvelte(resolved))) {
                            result = { resolvedPath: resolved, isSvelteOnly: true, hasSvelteReExports: true };
                        }
                        else {
                            const sveltePath = conditions.svelte;
                            if (sveltePath && is.string(sveltePath)) {
                                const resolved2 = await tryResolvePath(nodeModulesPath, sveltePath);
                                if (resolved2) {
                                    const svelteReExports2 = await hasSvelteReExports(resolved2);
                                    if (svelteReExports2 || (await hasExportStarToSvelte(resolved2))) {
                                        result = {
                                            resolvedPath: resolved2,
                                            isSvelteOnly: true,
                                            hasSvelteReExports: true,
                                        };
                                    }
                                    else {
                                        result = { resolvedPath: null, isSvelteOnly: false };
                                    }
                                }
                                else {
                                    result = { resolvedPath: null, isSvelteOnly: false };
                                }
                            }
                            else {
                                result = { resolvedPath: null, isSvelteOnly: false };
                            }
                        }
                    }
                    else {
                        result = { resolvedPath: null, isSvelteOnly: false };
                    }
                }
                else {
                    result = { resolvedPath: null, isSvelteOnly: false };
                }
            }
            else {
                const sveltePath = conditions.svelte;
                if (sveltePath && is.string(sveltePath)) {
                    const resolved = await tryResolvePath(nodeModulesPath, sveltePath);
                    if (resolved) {
                        const svelteReExports = await hasSvelteReExports(resolved);
                        if (svelteReExports) {
                            result = {
                                resolvedPath: resolved,
                                isSvelteOnly: true,
                                hasSvelteReExports: true,
                                isSvelteOnlyPackage: packageHasOnlySvelteCondition,
                            };
                        }
                        else if (packageHasOnlySvelteCondition) {
                            result = {
                                resolvedPath: resolved,
                                isSvelteOnly: true,
                                hasSvelteReExports: false,
                                isSvelteOnlyPackage: true,
                            };
                        }
                        else {
                            const fallbackResolved = await tryResolvePath(nodeModulesPath, ...FALLBACK_CANDIDATES);
                            if (fallbackResolved) {
                                const svelteReExports = await hasSvelteReExports(fallbackResolved);
                                result = {
                                    resolvedPath: fallbackResolved,
                                    isSvelteOnly: svelteReExports,
                                    hasSvelteReExports: svelteReExports,
                                    isSvelteOnlyPackage: packageHasOnlySvelteCondition,
                                };
                            }
                            else {
                                // Check subpath exports. We're inside the isObj(exports)
                                // branch, so `exports` IS the parsed exports object.
                                const subpathKeys = Object.keys(exports).filter(k => k !== '.' &&
                                    (k.includes('component') || k.includes('svelte') || k.endsWith('.svelte')));
                                let found = false;
                                for (const subpathKey of subpathKeys) {
                                    const subpathExport = exports[subpathKey];
                                    // The string subpath itself, else the first STRING among the
                                    // condition keys (non-strings are skipped, not fatal).
                                    const subpathStr = is.string(subpathExport)
                                        ? subpathExport
                                        : conditionString(subpathExport, 'svelte', 'import', 'default');
                                    if (subpathStr) {
                                        const subpathResolved = await tryResolvePath(nodeModulesPath, subpathStr);
                                        if (subpathResolved) {
                                            const svelteReExports = await hasSvelteReExports(subpathResolved);
                                            if (svelteReExports) {
                                                result = {
                                                    resolvedPath: subpathResolved,
                                                    isSvelteOnly: true,
                                                    hasSvelteReExports: true,
                                                };
                                                found = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                                if (!found) {
                                    result = { resolvedPath: null, isSvelteOnly: false };
                                }
                            }
                        }
                    }
                    else {
                        result = { resolvedPath: null, isSvelteOnly: false };
                    }
                }
                else {
                    const fallbackResolved = await tryResolvePath(nodeModulesPath, ...FALLBACK_CANDIDATES);
                    result = { resolvedPath: fallbackResolved ?? null, isSvelteOnly: false };
                }
            }
        }
        else {
            result = { resolvedPath: null, isSvelteOnly: false };
        }
    }
    return result;
};
//# sourceMappingURL=resolvePackageExport.js.map
/**
 * Resolution phase of the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Turns an import specifier into either an EARLY result (special cases and
 * package branches that own the whole rewrite: # import-map, $app shims,
 * svelte client, scoped/bare packages, unresolvable aliases) or a fully
 * resolved absolute path (normalization + existence fallbacks applied, then
 * memoized per specifier+sourceDir). The compile phase (./compile.js) owns
 * everything downstream of a resolved path.
 */
import path from 'node:path';
import fs from '@magic/fs';
import { getCwd } from '../../../../constants.js';
import { LRUCache } from '../../../caches/cache.js';
import { existsCached } from '../../../caches/pathCache.js';
import { tryStat } from '../../../fs.js';
import { traceStart, traceEnd } from '../../../trace/timing.js';
import { classifyImport } from '../../viteConfig/classifyImport.js';
import { resolveAlias } from '../../viteConfig/index.js';
import { computeRelativePath } from '../computeRelativePath.js';
import { getTempFilePath } from '../getTempFilePath.js';
import { resolveFilePath, SHIM_EXTENSION_CANDIDATES } from '../pathUtils.js';
import { resolveImportMapSpecifier, findNearestPackageJson } from '../resolveImportMap.js';
import { resolvePackageExport } from '../resolvePackageExport.js';
import { maybeOnDemandBarrel, resolveSvelteOnlyImport } from './svelteOnly.js';
// Memo of resolved absolute paths per (specifier, sourceDir). The fs probing
// below (stat/exists/extension candidates/barrel detection) dominates the cost
// of resolving a plain import, and the same specifier is re-resolved from many
// source files in every worker (e.g. util.js ~700x per cold run). Resolution
// is stable for the lifetime of a run (sources don't change while tests run),
// so a per-process memo is safe.
const resolvedPathCache = new LRUCache(4096);
export const resolveImportPath = async (ctx) => {
    const { importPath, sourceDir, sourceFilePath, importChain, code } = ctx;
    const resolveKey = `${importPath}\u0000${sourceDir}`;
    const memoized = resolvedPathCache.get(resolveKey);
    if (memoized !== undefined) {
        return memoized ? { resolvedPath: memoized } : { unresolved: true };
    }
    let resolvedPath;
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
        const shimsDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'shims', '$app');
        const shimPath = path.join(shimsDir, importPath.slice(5));
        const candidate = await resolveFilePath(shimPath, SHIM_EXTENSION_CANDIDATES);
        if (candidate) {
            return { early: { filePath: importPath, js: '', url: candidate } };
        }
    }
    if (importPath === 'svelte') {
        const svelteClient = path.resolve(getCwd(), 'node_modules/svelte/src/index-client.js');
        if (await existsCached(svelteClient)) {
            const sourceTmpFile = getTempFilePath(sourceFilePath);
            const fromDir = path.dirname(sourceTmpFile);
            const relativePath = computeRelativePath(fromDir, svelteClient);
            return { early: { filePath: importPath, js: '', url: relativePath } };
        }
    }
    if (importType === 'scoped') {
        // If we already resolved via package.json imports handling, skip package resolution
        if (!resolvedPath) {
            const scopedId = traceStart('resolve.scoped');
            if (importPath.startsWith('@magic/')) {
                traceEnd(scopedId);
                return { early: { filePath: importPath, js: '', url: null, skipProcessing: true } };
            }
            const resolved = await resolvePackageExport(importPath, sourceDir);
            traceEnd(scopedId);
            const svelteOnly = await resolveSvelteOnlyImport(resolved, importPath, sourceDir, importChain, code);
            if (svelteOnly) {
                return { early: svelteOnly };
            }
            const onDemandScoped = await maybeOnDemandBarrel(resolved.resolvedPath ?? null, sourceDir, code, importPath);
            if (onDemandScoped) {
                return { early: { filePath: importPath, js: '', url: onDemandScoped } };
            }
            return { early: { filePath: importPath, js: '', url: null, skipProcessing: true } };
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
                return { early: svelteOnly };
            }
            if (resolved.resolvedPath && !resolved.isSvelteOnly) {
                const sourceTmpFile = getTempFilePath(sourceFilePath);
                const fromDir = path.dirname(sourceTmpFile);
                const relativePath = computeRelativePath(fromDir, resolved.resolvedPath);
                traceEnd(bareId);
                return { early: { filePath: importPath, js: '', url: relativePath } };
            }
            traceEnd(bareId);
            return { early: { filePath: importPath, js: '', url: null, skipProcessing: true } };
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
            return { early: { filePath: importPath, js: '', url: null, skipProcessing: true } };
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
        return { early: { filePath: importPath, js: '', url: null, skipProcessing: true } };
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
    return resolvedPath ? { resolvedPath } : { unresolved: true };
};
//# sourceMappingURL=resolve.js.map
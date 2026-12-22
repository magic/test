import path from 'node:path';
import { pathToFileURL } from 'node:url';
import is from '@magic/types';
import { LRUCache } from '../../../lib/caches/LRUCache.js';
import { classifyImport } from '../../../lib/svelte/viteConfig/classifyImport.js';
import { escapeRegex } from '../../../lib/svelte/viteConfig/escapeRegex.js';
import { stripJsonComments } from '../../../lib/svelte/viteConfig/stripJsonComments.js';
import { VITE_CONFIG_NAMES } from '../../../lib/svelte/viteConfig/VITE_CONFIG_NAMES.js';
import { rehydrateAliasEntries } from './aliasSerial.js';
import { callBridge } from './bridge.js';
import { fileExists, isDirectory, readText, statOrNull } from './syncFs.js';
/**
 * Synchronous twin of the vite/tsconfig alias stack
 * (lib/svelte/viteConfig/{resolveAlias,parseTsConfig,findProjectRoot,
 * findConfigFile,loadViteAliases}.ts) for the registerHooks() loader.
 *
 * Same semantics, sync I/O:
 *   - fs probes are node:fs *Sync calls,
 *   - tsconfig parsing reuses the pure helpers (stripJsonComments,
 *     escapeRegex) with the same mapping rules,
 *   - the ONE genuinely async step — importing the user's vite.config.js —
 *     goes through the bridge worker (./bridge.ts), which imports the
 *     config in its own thread, normalizes `resolve.alias` there
 *     (normalizeAlias is pure) and posts the data back. The calling hook
 *     blocks on the bridge exactly like it blocked on the loader thread
 *     before; mtime+size validation keeps mid-run config edits working
 *     (tests write vite.config.js mid-run).
 *
 * Caches are per-thread like every other cache here (the sync hooks run in
 * the importing thread; the async collector keeps its own instances).
 */
// ---------------------------------------------------------------------------
// findProjectRoot (sync)
// ---------------------------------------------------------------------------
const projectRootCache = new LRUCache(100);
export const findProjectRootSync = (sourceDir) => {
    const cached = projectRootCache.get(sourceDir);
    if (cached) {
        return cached;
    }
    const root = process.cwd();
    let current = sourceDir;
    while (current && current !== path.dirname(current)) {
        if (fileExists(path.join(current, 'package.json'))) {
            projectRootCache.set(sourceDir, current);
            return current;
        }
        current = path.dirname(current);
    }
    projectRootCache.set(sourceDir, root);
    return root;
};
// ---------------------------------------------------------------------------
// findConfigFile (sync)
// ---------------------------------------------------------------------------
export const findConfigFileSync = (dir, configNames) => {
    for (const name of configNames) {
        const configPath = path.join(dir, name);
        if (fileExists(configPath)) {
            return configPath;
        }
    }
    return null;
};
// mtime + size of the tsconfig last parsed per root (null = no tsconfig.json),
// mirroring parseTsConfig's invalidation: configs may appear or change
// mid-run (SvelteKit scaffolds one during a run).
const loadedTsconfigMeta = new Map();
const tsconfigAliasCache = new LRUCache(200);
export const parseTsConfigSync = (rootDir) => {
    const cacheKey = rootDir + ':tsconfig';
    const cached = tsconfigAliasCache.get(cacheKey);
    if (cached) {
        if (loadedTsconfigMeta.has(rootDir)) {
            const tsconfigPath = path.join(rootDir, 'tsconfig.json');
            const recorded = loadedTsconfigMeta.get(rootDir);
            if (!recorded) {
                if (!fileExists(tsconfigPath)) {
                    return cached;
                }
            }
            else {
                const stat = statOrNull(tsconfigPath);
                if (stat && stat.mtimeMs === recorded.mtime && stat.size === recorded.size) {
                    return cached;
                }
            }
        }
    }
    const tsconfigPath = path.join(rootDir, 'tsconfig.json');
    if (!fileExists(tsconfigPath)) {
        tsconfigAliasCache.set(cacheKey, []);
        loadedTsconfigMeta.set(rootDir, null);
        return [];
    }
    try {
        const rawContent = readText(tsconfigPath);
        const content = stripJsonComments(rawContent);
        const tsconfig = JSON.parse(content);
        const baseUrl = tsconfig.compilerOptions?.baseUrl || '.';
        let paths = tsconfig.compilerOptions?.paths || {};
        // Also check .svelte-kit/tsconfig.json for additional paths (like $lib)
        const svelteKitTsconfigPath = path.join(rootDir, '.svelte-kit', 'tsconfig.json');
        if (fileExists(svelteKitTsconfigPath)) {
            const svelteKitRaw = readText(svelteKitTsconfigPath);
            const svelteKitConfig = JSON.parse(svelteKitRaw);
            const svelteKitPaths = svelteKitConfig.compilerOptions?.paths || {};
            // Normalize svelte-kit paths that use ../ to point to correct location
            const normalizedSvelteKitPaths = {};
            for (const [key, value] of Object.entries(svelteKitPaths)) {
                if (is.array(value) && value[0]?.startsWith('../')) {
                    // ../src/lib/* -> the ../ is relative to .svelte-kit/, so we need to go UP one level
                    // then back to src/lib/. So ../src/lib/* becomes src/lib/*
                    const normalizedTarget = value[0].replace(/^\.\.\//, '');
                    normalizedSvelteKitPaths[key] = [normalizedTarget];
                }
                else {
                    normalizedSvelteKitPaths[key] = value;
                }
            }
            // Merge paths, with svelte-kit paths taking precedence
            paths = { ...paths, ...normalizedSvelteKitPaths };
        }
        const resolvedBaseUrl = path.isAbsolute(baseUrl) ? baseUrl : path.resolve(rootDir, baseUrl);
        const aliases = Object.entries(paths).map(([pattern, targets]) => {
            const target = targets[0];
            if (!target) {
                return null;
            }
            const hasWildcard = pattern.endsWith('*') && !pattern.startsWith('^');
            const hasTargetWildcard = target.endsWith('*');
            let find;
            let replacement;
            if (hasWildcard) {
                const prefix = pattern.slice(0, -1);
                find = new RegExp(`^${escapeRegex(prefix)}(.*)`);
                if (hasTargetWildcard) {
                    const targetPrefix = target.slice(0, -1);
                    // If target is absolute (starts with /), use it directly without path.sep
                    // Otherwise resolve relative to baseUrl
                    if (targetPrefix.startsWith('/')) {
                        replacement = targetPrefix + '$1';
                    }
                    else {
                        replacement = path.resolve(resolvedBaseUrl, targetPrefix) + path.sep + '$1';
                    }
                }
                else if (target.startsWith('/')) {
                    // Absolute path without wildcard
                    replacement = target;
                }
                else {
                    replacement = path.resolve(resolvedBaseUrl, target);
                }
            }
            else {
                find = pattern;
                replacement = path.resolve(resolvedBaseUrl, target);
            }
            return { find, replacement };
        });
        const filteredAliases = aliases.filter((x) => x !== null);
        tsconfigAliasCache.set(cacheKey, filteredAliases);
        const stat = statOrNull(tsconfigPath);
        if (stat) {
            loadedTsconfigMeta.set(rootDir, { mtime: stat.mtimeMs, size: stat.size });
        }
        return filteredAliases;
    }
    catch (e) {
        const message = is.error(e) ? e.message : String(e);
        console.warn(`[svelte-alias] Failed to parse tsconfig.json: ${message}`);
        return [];
    }
};
// ---------------------------------------------------------------------------
// loadViteAliases (sync, via the bridge)
// ---------------------------------------------------------------------------
const loadedConfigMeta = new Map();
const viteAliasCache = new Map();
const loadViteAliasesSync = (rootDir) => {
    const cached = viteAliasCache.get(rootDir);
    if (cached && loadedConfigMeta.has(rootDir)) {
        const recorded = loadedConfigMeta.get(rootDir);
        const configPath = findConfigFileSync(rootDir, VITE_CONFIG_NAMES);
        if (!configPath) {
            if (recorded === null) {
                return cached;
            }
        }
        else if (recorded) {
            const stat = statOrNull(configPath);
            if (stat && stat.mtimeMs === recorded.mtime && stat.size === recorded.size) {
                return cached;
            }
        }
    }
    const configPath = findConfigFileSync(rootDir, VITE_CONFIG_NAMES);
    if (!configPath) {
        viteAliasCache.set(rootDir, []);
        loadedConfigMeta.set(rootDir, null);
        return [];
    }
    try {
        const stat = statOrNull(configPath);
        if (!stat) {
            return [];
        }
        // Cache-bust with mtime+size so a changed config is re-evaluated — the
        // bridge worker's ESM module cache would otherwise return the stale
        // module for the same URL (mtime alone ties for sub-tick rewrites).
        const configUrl = `${pathToFileURL(configPath).href}?t=${stat.mtimeMs}-${stat.size}`;
        const configDir = path.dirname(configPath);
        const result = callBridge({
            type: 'aliases',
            configUrl,
            configDir,
        });
        const aliases = rehydrateAliasEntries(result.aliases);
        viteAliasCache.set(rootDir, aliases);
        loadedConfigMeta.set(rootDir, { mtime: stat.mtimeMs, size: stat.size });
        return aliases;
    }
    catch {
        // Broken config: don't cache it so the next lookup retries (parity with
        // the async loadViteAliases, which returns [] without recording meta).
        return [];
    }
};
const rootAliasState = new LRUCache(200);
const refreshRootAliasState = (rootDir) => {
    const viteAliases = loadViteAliasesSync(rootDir);
    const tsAliases = parseTsConfigSync(rootDir);
    const rootStat = statOrNull(rootDir);
    const tsconfigPath = path.join(rootDir, 'tsconfig.json');
    const tsStat = statOrNull(tsconfigPath);
    const viteConfigPath = findConfigFileSync(rootDir, VITE_CONFIG_NAMES);
    const viteStat = viteConfigPath ? statOrNull(viteConfigPath) : null;
    const state = {
        rootMtimeMs: rootStat ? rootStat.mtimeMs : -1,
        tsconfig: tsStat ? { mtimeMs: tsStat.mtimeMs, size: tsStat.size } : null,
        vite: viteStat && viteConfigPath
            ? { path: viteConfigPath, mtimeMs: viteStat.mtimeMs, size: viteStat.size }
            : null,
        aliases: [...viteAliases, ...tsAliases],
    };
    rootAliasState.set(rootDir, state);
    return state;
};
const getRootAliasesSync = (rootDir) => {
    const state = rootAliasState.get(rootDir);
    if (state) {
        // A single stat of the root directory catches any file creation or
        // deletion inside it (directory mtime); in-place edits of the tracked
        // configs are caught by stat'ing exactly those files.
        const rootStat = statOrNull(rootDir);
        if (rootStat && rootStat.mtimeMs === state.rootMtimeMs) {
            if (state.tsconfig) {
                const tsStat = statOrNull(path.join(rootDir, 'tsconfig.json'));
                if (!tsStat ||
                    tsStat.mtimeMs !== state.tsconfig.mtimeMs ||
                    tsStat.size !== state.tsconfig.size) {
                    return refreshRootAliasState(rootDir).aliases;
                }
            }
            if (state.vite) {
                const viteStat = statOrNull(state.vite.path);
                if (!viteStat ||
                    viteStat.mtimeMs !== state.vite.mtimeMs ||
                    viteStat.size !== state.vite.size) {
                    return refreshRootAliasState(rootDir).aliases;
                }
            }
            return state.aliases;
        }
    }
    return refreshRootAliasState(rootDir).aliases;
};
export const resolveAliasSync = (importPath, sourceFilePath, options = {}) => {
    const { includeShims } = options;
    const importType = classifyImport(importPath);
    // For non-shim mode, only process relative, vite-alias and scoped imports
    if (!includeShims &&
        importType !== 'relative' &&
        importType !== 'vite-alias' &&
        importType !== 'scoped') {
        return null;
    }
    // For shim mode, also handle bare imports
    if (includeShims &&
        importType !== 'vite-alias' &&
        importType !== 'bare' &&
        importType !== 'scoped') {
        return null;
    }
    const sourceDir = path.dirname(sourceFilePath);
    const rootDir = findProjectRootSync(sourceDir);
    const allAliases = getRootAliasesSync(rootDir);
    for (const { find, replacement } of allAliases) {
        let resolved = null;
        if (is.string(find)) {
            if (importPath === find || importPath.startsWith(find + '/')) {
                if (importPath === find) {
                    resolved = replacement;
                }
                else {
                    resolved = importPath.replace(find, replacement);
                }
            }
        }
        else if (is.regex(find)) {
            const match = importPath.match(find);
            if (match) {
                resolved = importPath.replace(find, replacement);
            }
        }
        if (resolved) {
            // Remote URL alias targets (e.g. a custom engine build served over
            // http/https) are not local files: return them as-is so the load hook
            // can fetch the source. fs probing below is only for local paths.
            if (/^https?:\/\//.test(resolved)) {
                return resolved;
            }
            // Try with extensions, handling .js->.ts conversion
            const withExtensions = [
                '',
                '.js',
                '.svelte',
                '.ts',
                '/index.js',
                '/index.svelte',
                '/index.ts',
            ];
            // Also try removing the .js extension and adding .ts
            let baseResolved = resolved;
            if (resolved.endsWith('.js')) {
                baseResolved = resolved.slice(0, -3); // remove .js
            }
            for (const ext of withExtensions) {
                const withExt = resolved + ext;
                if (fileExists(withExt)) {
                    // Skip if withExt is a directory and ext is empty (raw resolved path is a directory)
                    if (ext === '') {
                        if (isDirectory(withExt)) {
                            continue;
                        }
                    }
                    return withExt;
                }
                // Also try without .js
                if (baseResolved !== resolved) {
                    const noJsExt = baseResolved + ext;
                    if (fileExists(noJsExt)) {
                        // Similarly, skip if noJsExt is a directory when ext is empty
                        if (ext === '') {
                            if (isDirectory(noJsExt)) {
                                continue;
                            }
                        }
                        return noJsExt;
                    }
                }
            }
        }
    }
    return null;
};
// ---------------------------------------------------------------------------
// init warm (called by registerLoader before the hooks go live)
// ---------------------------------------------------------------------------
/**
 * Pre-resolve the alias state for the process cwd so the first aliased
 * import does not pay the bridge spawn + config import on the critical
 * path. Best-effort: a failing config surfaces on the first real lookup
 * (which retries), exactly like the async loader's init warm did.
 */
export const warmSyncAliases = () => {
    const rootDir = process.cwd();
    if (!findConfigFileSync(rootDir, VITE_CONFIG_NAMES)) {
        return; // no vite config: the sync stack needs no bridge at all
    }
    loadViteAliasesSync(rootDir);
};
//# sourceMappingURL=syncAliases.js.map
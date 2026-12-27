/**
 * The synchronous resolve hook — extracted from src/bin/lib/tsLoader.ts.
 *
 * Every resolution strategy lives here as an ordered chain (mirroring the
 * original if-chain precedence):
 *   1. virtual: scheme → empty module
 *   2. absolute http(s) URL → bridge-materialized local file
 *   3. Vite query imports (?worker&url etc.) → stub modules
 *   4. svelte browser-target (single client runtime)
 *   5. remote-URL parents → bridge-materialized absolute specifiers
 *   6. $app/* shims + $app/env/{private,public} synthesis
 *   7. bare specifiers from CACHE_DIR parents → real node_modules entries
 *   8. relative specifiers from CACHE_DIR parents → source-tree mirror
 *   9. .js → .ts conversions (file:// URLs and plain)
 *  10. vite aliases / tsconfig paths
 *  11. .svelte → compile via bridge
 *  12. .svelte.js with runes → compile via bridge
 *  13. unscoped svelte-only packages (P1)
 *  14. scoped packages (@scope/pkg exports maps)
 *  15. extensionless relative → .svelte/.svelte.ts/.svelte.js/.ts/.js
 *  16. explicit .ts imports
 *  17. # import-map specifiers (nearest package.json)
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR } from '../../../constants.js';
import { isObj } from '../../../lib/guards.js';
import { hasSvelteRunes } from '../../../lib/svelte/compile/astParse.js';
import { traceStart, traceEnd } from '../../../lib/trace/timing.js';
import { callBridge } from '../sync/bridge.js';
import { resolveAliasSync } from '../sync/syncAliases.js';
import { fileExists, readText } from '../sync/syncFs.js';
import { resolveAppEnvSubpathSync, resolveAppImportSync } from './appShims.js';
import { remoteModuleCache, svelteCompileMemo, svelteJsCompileMemo } from './cache.js';
import { findNearestPackageJsonSync, resolveImportMapSpecifierSync } from './packages.js';
import { resolveQueryImportSync } from './queries.js';
import { isSvelteAvailable, resolveCacheRelativeSync, resolveRealPackageEntrySync, resolveSvelteBrowserTargetSync, resolveSvelteOnlyUnscopedPackageSync, } from './svelte.js';
// ---------------------------------------------------------------------------
// Bridge-backed async work (remote modules, svelte compiles, rune compiles)
// ---------------------------------------------------------------------------
// Remote URL modules (vite aliases pointing at an http/https build, e.g. a
// custom three engine): materialize them as local cached files via the
// bridge worker (the fetch itself is async by nature). The fetch, the
// relative-specifier rewrite and the CACHE_DIR/remote cache live in
// lib/remote/remoteModules.ts — shared with any async caller.
export const bridgeRemoteModule = (remoteUrl) => {
    const cached = remoteModuleCache.get(remoteUrl);
    if (cached) {
        return cached;
    }
    const result = callBridge({ type: 'remote', url: remoteUrl });
    if (!result.localUrl) {
        throw new Error(`Bridge returned no local URL for remote module ${remoteUrl}`);
    }
    remoteModuleCache.set(remoteUrl, result.localUrl);
    return result.localUrl;
};
// Get or compile a Svelte file (persistent-cache aware, island-checked) via
// the bridge worker, which runs the full compileSvelteWithWrite pipeline.
// The memo only remembers the artifact URL per source path — Node's module
// cache already pins one evaluation per URL for the process lifetime, so a
// repeated resolve of the same source can never load anything new.
export const compileSvelteFileSync = (filePath) => {
    const memo = svelteCompileMemo.get(filePath);
    if (memo) {
        return memo;
    }
    const id = traceStart(`compileSvelteWithWrite ${path.basename(filePath)}`);
    try {
        const result = callBridge({ type: 'compileSvelte', filePath });
        if (result.importUrl) {
            svelteCompileMemo.set(filePath, result.importUrl);
            traceEnd(id, 'compiled');
            return result.importUrl;
        }
        traceEnd(id, 'ERROR: no result');
        return undefined;
    }
    catch (e) {
        traceEnd(id, `ERROR: ${is.error(e) ? e.message : String(e)}`);
        throw e;
    }
};
// In-flight .svelte.js rune compilations: the source is read on the hook
// thread (rune detection), the compile itself runs in the bridge worker
// (processImports is async by nature). Sync hooks cannot overlap, so no
// pending-promise dedup is needed — a plain memo suffices.
export const compileSvelteJsSync = (resolvedPath, source) => {
    const memo = svelteJsCompileMemo.get(resolvedPath);
    if (memo) {
        return memo;
    }
    const result = callBridge({
        type: 'compileSvelteJs',
        filePath: resolvedPath,
        source,
    });
    if (!result.importUrl) {
        throw new Error(`Bridge returned no import URL for ${resolvedPath}`);
    }
    svelteJsCompileMemo.set(resolvedPath, result.importUrl);
    return result.importUrl;
};
// Node cannot load raw .svelte sources - if the resolved file is a .svelte
// component, compile it first and return the compiled module URL instead of
// the raw file URL (the load hook has no handler for .svelte URLs).
export const returnFileUrlSync = (filePath) => {
    if (isSvelteAvailable() && filePath.endsWith('.svelte')) {
        const importUrl = compileSvelteFileSync(filePath);
        if (importUrl) {
            return { url: importUrl, shortCircuit: true };
        }
    }
    return { url: pathToFileURL(filePath).href, shortCircuit: true };
};
// ---------------------------------------------------------------------------
// Virtual modules (vite/paraglide `virtual:` scheme)
// ---------------------------------------------------------------------------
// Empty module served for `virtual:` scheme imports (vite/paraglide virtual
// modules): a real URL Node cannot resolve, so an empty placeholder keeps
// the import graph alive. Sits in bin/lib/ (one level up from this module).
const EMPTY_MODULE_URL = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'empty-module.js')).href;
export const handleVirtualModuleSync = () => ({
    url: EMPTY_MODULE_URL,
    shortCircuit: true,
});
// ---------------------------------------------------------------------------
// Svelte target → import URL (raw .svelte compiles; plain JS/TS as-is)
// ---------------------------------------------------------------------------
/**
 * Resolve a package's `svelte`-condition target to an importable URL. Raw
 * .svelte sources must be compiled first (the load hook has no handler for
 * .svelte URLs). Plain JS/TS entries — the svelte-easy-crop barrel shape
 * (`svelte` -> index.js -> imports .svelte) — are returned as-is: Node
 * loads them natively and their inner .svelte/.svelte.js imports go through
 * the resolve+load hooks below. Compiling a plain JS barrel as a Svelte
 * component would turn its source code into template text.
 */
export const svelteTargetToImportUrlSync = (sveltePath) => {
    if (sveltePath.endsWith('.svelte')) {
        return compileSvelteFileSync(sveltePath);
    }
    return pathToFileURL(sveltePath).href;
};
// ---------------------------------------------------------------------------
// The resolve hook
// ---------------------------------------------------------------------------
export const resolveSync = (specifier, context, nextResolve) => {
    try {
        // Handle virtual: scheme (e.g. virtual:paraglide/<hash>/messages/_index.js)
        // used by vite plugins like paraglide-js to generate virtual modules.
        if (specifier.startsWith('virtual:')) {
            return handleVirtualModuleSync();
        }
        // Absolute remote URL imports (specifiers rewritten by
        // rewriteRemoteSource, or explicit http(s) imports): materialize directly.
        if (/^https?:\/\//.test(specifier)) {
            return { url: bridgeRemoteModule(specifier), shortCircuit: true };
        }
        // Vite-style query imports (?worker&url, ?worker, ?url, ?raw, ?inline):
        // serve a deterministic stub instead of evaluating the target file.
        // Only bare/relative/alias specifiers qualify — file:, node: and virtual:
        // specifiers keep their native behavior (an http URL's own `?` was already
        // handled above).
        if (specifier.includes('?') &&
            !specifier.startsWith('file:') &&
            !specifier.startsWith('node:') &&
            !specifier.startsWith('virtual:')) {
            const queryHandled = resolveQueryImportSync(specifier, context, nextResolve, resolveSync);
            if (queryHandled) {
                return queryHandled;
            }
        }
        // svelte runtime: prefer the `browser` (client) variant so that dependencies
        // importing bare `svelte` (e.g. svelte-maplibre's context.svelte.js)
        // share the client runtime instance used by mount() - a single
        // component_context for setContext/getContext.
        if (specifier === 'svelte' || specifier.startsWith('svelte/')) {
            const browserTarget = resolveSvelteBrowserTargetSync(specifier);
            if (browserTarget && fileExists(browserTarget)) {
                return { url: pathToFileURL(browserTarget).href, shortCircuit: true };
            }
        }
        // Remote URL parents (a cached http/https module graph, e.g. the three
        // engine): resolve relative/absolute specifiers against the remote base
        // and materialize the result as a local cached file as well.
        if (context.parentURL &&
            /^https?:\/\//.test(context.parentURL) &&
            !specifier.startsWith('node:') &&
            !specifier.startsWith('file://')) {
            const absolute = new URL(specifier, context.parentURL).href;
            return { url: bridgeRemoteModule(absolute), shortCircuit: true };
        }
        // Direct handling of $app imports - resolve to built-in shims
        if (specifier.startsWith('$app')) {
            const resolved = resolveAppImportSync(specifier);
            if (resolved) {
                return { url: pathToFileURL(resolved).href, shortCircuit: true };
            }
            // SvelteKit 3 env subpaths (generated per project from src/env.ts)
            if (context.parentURL) {
                const envUrl = resolveAppEnvSubpathSync(specifier, new URL(context.parentURL).pathname);
                if (envUrl) {
                    return { url: envUrl, shortCircuit: true };
                }
            }
        }
        // Bare package imports from files living inside CACHE_DIR (transpiled test
        // files, compiled components) would resolve against the cache's partial
        // `node_modules` mirror (compiled .svelte.js files only, no package.json)
        // and fail. Resolve such specifiers against the real node_modules instead.
        if (context.parentURL &&
            context.parentURL.startsWith('file://') &&
            !specifier.startsWith('.') &&
            !specifier.startsWith('#') &&
            !specifier.startsWith('$') &&
            !specifier.startsWith('file:') &&
            !specifier.startsWith('node:') &&
            new URL(context.parentURL).pathname.startsWith(path.join(process.cwd(), CACHE_DIR) + path.sep)) {
            const entry = resolveRealPackageEntrySync(specifier);
            if (entry) {
                return { url: pathToFileURL(entry).href, shortCircuit: true };
            }
        }
        // Relative imports from files living inside CACHE_DIR (transformed test
        // files written by the collector, compiled components) resolve against
        // the cache mirror, which lacks the original tree's siblings. Map the
        // specifier back to the original source location (cache layout mirrors
        // the source layout) and resolve there.
        if (context.parentURL &&
            context.parentURL.startsWith('file://') &&
            specifier.startsWith('.') &&
            !specifier.startsWith('file:')) {
            const sourcePath = resolveCacheRelativeSync(context.parentURL, specifier);
            if (sourcePath) {
                if (sourcePath.endsWith('.svelte')) {
                    const importUrl = compileSvelteFileSync(sourcePath);
                    if (importUrl) {
                        return { url: importUrl, shortCircuit: true };
                    }
                }
                return { url: pathToFileURL(sourcePath).href, shortCircuit: true };
            }
        }
        // Handle .js -> .ts conversion for absolute file:// URLs
        if (specifier.endsWith('.js') && specifier.startsWith('file://')) {
            const tsUrl = specifier.replace(/\.js$/, '.ts');
            const tsPath = tsUrl.replace('file://', '');
            if (fileExists(tsPath)) {
                return { url: tsUrl, shortCircuit: true };
            }
        }
        // Handle .js -> .ts conversion for imports without compiled JS
        if (specifier.endsWith('.js') && context.parentURL) {
            const parentDir = path.dirname(new URL(context.parentURL).pathname);
            const jsPath = path.resolve(parentDir, specifier);
            const tsPath = jsPath.slice(0, -3) + '.ts';
            if (fileExists(tsPath)) {
                return nextResolve(specifier.replace(/\.js$/, '.ts'), context);
            }
        }
        // Try alias resolution (vite aliases + tsconfig paths)
        if (context.parentURL) {
            try {
                const aliasResolved = resolveAliasSync(specifier, new URL(context.parentURL).pathname, {
                    includeShims: true,
                });
                if (aliasResolved) {
                    // Remote URL alias target (e.g. a custom engine build served over
                    // http/https): materialize it as a local cached file (see
                    // bridgeRemoteModule) so coverage never sees non-file URLs.
                    if (/^https?:\/\//.test(aliasResolved)) {
                        return { url: bridgeRemoteModule(aliasResolved), shortCircuit: true };
                    }
                    // Check if resolved path exists, try extensions if not
                    const withExtensions = ['', '.ts', '.svelte.ts', '.js', '/index.ts', '/index.js'];
                    for (const ext of withExtensions) {
                        if (fileExists(aliasResolved + ext)) {
                            return returnFileUrlSync(aliasResolved + ext);
                        }
                    }
                    return returnFileUrlSync(aliasResolved);
                }
            }
            catch (e) {
                log.error('Error', e);
            }
        }
        // Handle .svelte files
        if (isSvelteAvailable() && specifier.endsWith('.svelte') && context.parentURL) {
            let resolvedPath;
            if (specifier.startsWith('file://')) {
                resolvedPath = specifier.replace('file://', '');
            }
            else {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                resolvedPath = path.resolve(parentDir, specifier);
            }
            if (fileExists(resolvedPath)) {
                const importUrl = compileSvelteFileSync(resolvedPath);
                if (importUrl) {
                    return { url: importUrl, shortCircuit: true };
                }
            }
        }
        // Handle .svelte.js files with Svelte 5 runes
        if (isSvelteAvailable() && specifier.endsWith('.svelte.js') && context.parentURL) {
            // Handle file:// URL specifiers (e.g. from compiled component imports)
            let resolvedPath;
            if (specifier.startsWith('file://')) {
                resolvedPath = new URL(specifier).pathname;
            }
            else {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                resolvedPath = path.resolve(parentDir, specifier);
            }
            if (fileExists(resolvedPath)) {
                const source = readText(resolvedPath);
                if (hasSvelteRunes(source)) {
                    return { url: compileSvelteJsSync(resolvedPath, source), shortCircuit: true };
                }
            }
        }
        // Handle unscoped bare packages that export ONLY the svelte condition
        // (e.g. svelte-easy-crop: exports { '.': { types, svelte } }) — the whole
        // unscoped Svelte-library ecosystem. Node's resolution rejects such
        // exports maps (ERR_PACKAGE_PATH_NOT_EXPORTED — "svelte" is not a Node
        // condition), which forced consumers to patch node_modules package.json
        // files with a `default` condition. Mirror the scoped-package block
        // below: compile the package's svelte entry like the scoped path does.
        // Gate: `svelte` present and NO server-safe condition (import/browser/
        // default/node/require) — packages that declare one keep their normal
        // resolution. Adding 'svelte' to resolveRealPackageEntry's pick() list
        // instead would hijack exactly those packages (.plans/COMPONENTS.md, P1).
        // The per-package answer is cached (see resolveSvelteOnlyUnscopedPackage).
        if (isSvelteAvailable() &&
            !specifier.includes('/') &&
            !specifier.startsWith('@') &&
            !specifier.startsWith('.') &&
            !specifier.startsWith('#') &&
            !specifier.startsWith('$') &&
            !specifier.startsWith('file:') &&
            !specifier.startsWith('node:') &&
            !specifier.startsWith('virtual:') &&
            !/^https?:\/\//.test(specifier) &&
            specifier !== 'svelte' &&
            !specifier.startsWith('svelte/')) {
            const sveltePath = resolveSvelteOnlyUnscopedPackageSync(specifier);
            if (sveltePath) {
                const importUrl = svelteTargetToImportUrlSync(sveltePath);
                if (importUrl) {
                    return { url: importUrl, shortCircuit: true };
                }
            }
        }
        // Handle scoped packages (non-magic)
        if (specifier.startsWith('@') && specifier.includes('/') && context.parentURL) {
            if (specifier.startsWith('@magic/')) {
                return nextResolve(specifier, context);
            }
            const parts = specifier.split('/');
            const packageName = parts[0] + '/' + parts[1];
            const nodeModulesPath = path.join(process.cwd(), 'node_modules', packageName);
            const pkgPath = path.join(nodeModulesPath, 'package.json');
            if (fileExists(pkgPath)) {
                const parsed = JSON.parse(readText(pkgPath));
                const pkg = isObj(parsed) ? parsed : {};
                const pkgExports = isObj(pkg.exports) ? pkg.exports : undefined;
                const exportsRoot = pkgExports?.['.'];
                if (isSvelteAvailable() &&
                    is.objectNative(exportsRoot) &&
                    is.str(exportsRoot.svelte) &&
                    !('import' in exportsRoot)) {
                    const sveltePath = path.join(nodeModulesPath, exportsRoot.svelte);
                    if (fileExists(sveltePath)) {
                        const importUrl = svelteTargetToImportUrlSync(sveltePath);
                        if (importUrl) {
                            return { url: importUrl, shortCircuit: true };
                        }
                    }
                }
                if (pkgExports) {
                    const subpath = parts.slice(2).join('/');
                    for (const [key, val] of Object.entries(pkgExports)) {
                        if (key !== '.' && is.str(val)) {
                            const keyWithoutExt = key.replace(/\.js$/, '').replace(/\.mjs$/, '');
                            const subpathWithoutExt = subpath.replace(/\.js$/, '').replace(/\.mjs$/, '');
                            if (key === `./${subpath}` ||
                                key === `./${subpath}.js` ||
                                keyWithoutExt === `./${subpathWithoutExt}`) {
                                const jsPath = path.join(nodeModulesPath, val);
                                if (fileExists(jsPath)) {
                                    return { url: pathToFileURL(jsPath).href, shortCircuit: true };
                                }
                            }
                        }
                    }
                }
            }
        }
        // Handle relative imports without extension - check .svelte
        if (isSvelteAvailable() &&
            specifier.startsWith('.') &&
            !specifier.endsWith('.ts') &&
            !specifier.endsWith('.js') &&
            !specifier.endsWith('.mjs')) {
            if (context.parentURL) {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                const sveltePath = path.resolve(parentDir, specifier + '.svelte');
                const svelteTsPath = path.resolve(parentDir, specifier + '.svelte.ts');
                const svelteJsPath = path.resolve(parentDir, specifier + '.svelte.js');
                const sveltePathExists = fileExists(sveltePath);
                const svelteTsPathExists = fileExists(svelteTsPath);
                const svelteJsPathExists = fileExists(svelteJsPath);
                let finalSveltePath = undefined;
                if (sveltePathExists) {
                    finalSveltePath = sveltePath;
                }
                else if (svelteTsPathExists) {
                    finalSveltePath = svelteTsPath;
                }
                else if (svelteJsPathExists) {
                    finalSveltePath = svelteJsPath;
                }
                if (finalSveltePath) {
                    const importUrl = compileSvelteFileSync(finalSveltePath);
                    if (importUrl) {
                        return { url: importUrl, shortCircuit: true };
                    }
                }
                const tsPath = path.resolve(parentDir, specifier + '.ts');
                const jsPath = path.resolve(parentDir, specifier + '.js');
                if (fileExists(tsPath)) {
                    return { url: pathToFileURL(tsPath).href, shortCircuit: true };
                }
                if (fileExists(jsPath)) {
                    return { url: pathToFileURL(jsPath).href, shortCircuit: true };
                }
            }
        }
        // Handle explicit .ts imports (e.g., import './file.ts')
        if (specifier.endsWith('.ts') && context.parentURL) {
            const parentDir = path.dirname(new URL(context.parentURL).pathname);
            const tsPath = path.resolve(parentDir, specifier);
            if (fileExists(tsPath)) {
                return { url: pathToFileURL(tsPath).href, shortCircuit: true };
            }
        }
        // Handle #-prefixed import map specifiers (defined in package.json imports field)
        // e.g. #src/lib/stats/info.js -> src/lib/stats/info.ts,
        // #lib/actions/clickOutside.svelte.js -> src/lib/actions/clickOutside.svelte.ts.
        // Uses the nearest package.json to the importing module (not process.cwd())
        // so import maps from nested packages (e.g. node_modules/@magic/test) work too.
        if (specifier.startsWith('#')) {
            let pkgJsonPath;
            if (context.parentURL && !context.parentURL.startsWith('data:')) {
                pkgJsonPath = findNearestPackageJsonSync(new URL(context.parentURL).pathname);
            }
            else {
                pkgJsonPath = path.resolve(process.cwd(), 'package.json');
            }
            const resolved = resolveImportMapSpecifierSync(specifier, pkgJsonPath);
            if (resolved) {
                return returnFileUrlSync(resolved);
            }
        }
    }
    catch (e) {
        log.error('Error resolving file', e);
        throw e;
    }
    return nextResolve(specifier, context);
};
//# sourceMappingURL=resolve.js.map
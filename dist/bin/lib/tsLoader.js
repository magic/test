import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR, getCwd } from '../../constants.js';
import { cacheManager } from '../../lib/caches/cache.js';
import { writeAtomic } from '../../lib/caches/persistentCache.js';
import { armDomLazy } from '../../lib/dom/globals.js';
import { get as httpGet } from '../../lib/http.js';
import { hasSvelteRunes, extractImportsSync } from '../../lib/svelte/compile/astParse.js';
import { compileSvelteWithWrite } from '../../lib/svelte/compile/compileSvelteWithWrite.js';
import { getTempFilePath } from '../../lib/svelte/compile/getTempFilePath.js';
import { processImports } from '../../lib/svelte/compile/processImports.js';
import { findNearestPackageJson, resolveImportMapSpecifier, } from '../../lib/svelte/compile/resolveImportMap.js';
import { writeTempFile } from '../../lib/svelte/compile/resolveSvelteOnlyExports.js';
import { transformForNode } from '../../lib/svelte/compile/transformForNode.js';
import { writeQueue } from '../../lib/svelte/compile/writeQueue.js';
import { findProjectRoot } from '../../lib/svelte/viteConfig/findProjectRoot.js';
import { loadViteConfig } from '../../lib/svelte/viteConfig/loadViteConfig.js';
import { resolveAlias } from '../../lib/svelte/viteConfig/resolveAlias.js';
import { traceStart, traceEnd } from '../../lib/trace/timing.js';
import { cachedTranspile } from './transpileCache.js';
import { handleVirtualModule } from './virtual-module.js';
// Svelte is optional - only required when .svelte files are tested
let svelteAvailable = false;
let svelteCompilerCache = null;
try {
    const mod = await import('svelte/compiler');
    svelteCompilerCache = mod;
    svelteAvailable = true;
}
catch {
    // svelte not installed, svelte-specific blocks will be skipped
}
const getCompileModule = () => {
    if (!svelteCompilerCache) {
        svelteCompilerCache = import('svelte/compiler');
    }
    return Promise.resolve(svelteCompilerCache);
};
// Track files currently being loaded to prevent circular dependency hangs
const currentlyLoading = new Set();
// In-flight .svelte.js compilations, keyed by resolved source path. Concurrent
// workers resolving the same rune-bearing module (e.g. svelte-maplibre's
// context.svelte.js) on a cold cache must share ONE compilation: without this
// guard, 50+ workers can race to compile the same file, and some may load raw
// uncompiled source with bare `$state` before any compilation completes.
const svelteJsPendingPromises = new Map();
// Bound remote module fetches with a hard timeout. A half-dead remote build
// server (accepts TCP, never responds) would otherwise hang the fetch
// forever — in a worker that never posts or exits, which stalls the whole
// run (see .plans/FIX_HANG.md, B3).
//
// MUST go through node:http/https (lib/http.ts), NOT the global fetch:
// after initGlobals() installs the happy-dom window, the global fetch and
// AbortController are happy-dom's, and its signal handling cannot cancel a
// pending request to a non-responding server — abort() fires, the request
// just keeps hanging. node:http gives us a real socket-level timeout.
const REMOTE_TIMEOUT_MS = parseInt(process.env.MAGIC_TEST_REMOTE_TIMEOUT_MS || '30000', 10);
const fetchRemoteModule = async (url) => {
    try {
        const source = await httpGet(url, { timeout: REMOTE_TIMEOUT_MS });
        if (is.str(source)) {
            return source;
        }
        throw new Error(`Remote module ${url} did not return text (got ${typeof source})`);
    }
    catch (e) {
        const msg = is.instance(e, Error) ? e.message : String(e);
        if (msg.startsWith('Request timeout')) {
            throw new Error(`Timed out fetching remote module ${url} after ${REMOTE_TIMEOUT_MS} ms`, {
                cause: e,
            });
        }
        throw e;
    }
};
// Warm the user vite config and the whole compile pipeline at loader init.
// Dynamic imports that run while a resolve/load hook is still being awaited can
// deadlock Node's ESM loader, so eagerly load them here (outside hook context)
// to populate the module map before any test module is imported.
await loadViteConfig(process.cwd());
// Set up the DOM for the loader thread: by default armDomLazy() builds the
// happy-dom window eagerly here (before any test module is imported —
// .plans/COMPONENTS.md, P3), so .svelte.ts files using browser APIs never see
// a half-built global state; MAGIC_TEST_LAZY_DOM=1 defers the build to the
// first real DOM access instead.
armDomLazy();
// Use shared cache manager for all Svelte compilation
// Helper to get or compile a Svelte file with caching
const compileSvelteFile = async (filePath) => {
    const id = traceStart(`compileSvelteWithWrite ${path.basename(filePath)}`);
    try {
        const result = await cacheManager.getOrCompile(filePath, async () => compileSvelteWithWrite(filePath));
        traceEnd(id, result?.cacheStatus?.cached ? `cached [${result.cacheStatus.source || '?'}]` : 'compiled');
        if (result?.importUrl) {
            await writeQueue.flushPath(result.importUrl.replace('file://', ''));
            return result.importUrl;
        }
        if (result?.js) {
            const tmpFile = getTempFilePath(filePath);
            const tmpFileAbs = path.resolve(process.cwd(), tmpFile);
            await writeQueue.flushPath(tmpFileAbs);
            return pathToFileURL(tmpFileAbs).href;
        }
        traceEnd(id, 'ERROR: no result');
        return undefined;
    }
    catch (e) {
        traceEnd(id, `ERROR: ${is.error(e) ? e.message : String(e)}`);
        throw e;
    }
};
// Node cannot load raw .svelte sources - if the resolved file is a .svelte
// component, compile it first and return the compiled module URL instead of
// the raw file URL (the load hook has no handler for .svelte URLs).
// Remote URL alias targets (e.g. a custom three engine served over http/https)
// must be materialized as local files: V8 coverage records the module URL and
// c8 crashes when normalizing non-file URLs. Fetch each URL once, cache the
// source under CACHE_DIR/remote, and serve the local file URL instead.
const remoteModuleCache = new Map();
// Remote builds use relative specifiers ("./three.core.js"). Once the module
// is served from a local cache file those relatives would resolve against the
// cache dir, so rewrite them to absolute remote URLs. The resolve hook then
// materializes the absolute URLs as local files in turn.
const rewriteRemoteSource = (source, base) => {
    const toAbsolute = (rel) => new URL(rel, base).href;
    return source.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.\.{0,1}\/[^'"]*)\2/g, (_m, pre, quote, rel) => pre + quote + toAbsolute(rel) + quote);
};
const materializeRemoteModule = async (remoteUrl) => {
    let pending = remoteModuleCache.get(remoteUrl);
    if (!pending) {
        pending = (async () => {
            const hash = crypto.createHash('sha1').update(remoteUrl).digest('hex');
            const dest = path.join(getCwd(), CACHE_DIR, 'remote', `${hash}.mjs`);
            try {
                const source = await fetchRemoteModule(remoteUrl);
                await fs.mkdirp(path.dirname(dest));
                try {
                    await fs.access(dest);
                }
                catch {
                    await fs.writeFile(dest, rewriteRemoteSource(source, remoteUrl));
                }
            }
            catch (e) {
                // The remote build server can be down (e.g. a local dev engine). Fall
                // back to the last materialized copy so imports still resolve instead
                // of failing the whole module graph.
                try {
                    await fs.access(dest);
                    log.warn(`Remote module ${remoteUrl} unreachable (${is.instance(e, Error) ? e.message : e}); ` +
                        'using cached copy');
                }
                catch {
                    throw e;
                }
            }
            return pathToFileURL(dest).href;
        })();
        remoteModuleCache.set(remoteUrl, pending);
        pending.catch(() => remoteModuleCache.delete(remoteUrl));
    }
    return pending;
};
const returnFileUrl = async (filePath) => {
    if (svelteAvailable && filePath.endsWith('.svelte')) {
        const importUrl = await compileSvelteFile(filePath);
        if (importUrl) {
            return { url: importUrl, shortCircuit: true };
        }
    }
    return { url: pathToFileURL(filePath).href, shortCircuit: true };
};
export const resolve = async (specifier, context, nextResolve) => {
    const id = traceStart(`tsLoader.resolve ${specifier.split('/').pop() || specifier}`);
    try {
        return await resolveImpl(specifier, context, nextResolve);
    }
    finally {
        traceEnd(id);
    }
};
// ---------------------------------------------------------------------------
// Vite-style query imports (?worker&url, ?worker, ?url, ?raw, ?inline).
//
// Vite rewrites these specifiers at build time; Node has no equivalent, so
// without handling, `import url from 'x.mjs?worker&url'` resolves to the REAL
// file and evaluates it as an ordinary module — a worker script needs `self`
// (crashes outside a DOM context) and exports no default (the import silently
// becomes `undefined`). We serve a deterministic stub instead, matching Vite
// semantics:
//   ?worker&url / ?url  → default export: the URL string of the real file
//   ?worker             → default export: a Worker factory that fails fast
//   ?raw / ?inline      → default export: the file contents as a string
// Unknown query suffixes fall through to the legacy resolution path (Node
// tolerates and ignores the query) — no behavior change for other tools' query
// idioms. Specifiers without `?` are never affected.
// ---------------------------------------------------------------------------
const queryStubCache = new Map();
const WORKER_STUB_SOURCE = [
    'export default class WorkerStub {',
    '  constructor() {',
    '    throw new Error(',
    '      "Web Workers are not supported in @magic/test — the worker script is not executed; stub the worker in your test instead.",',
    '    )',
    '  }',
    '}',
    '',
].join('\n');
const resolveQueryImport = async (specifier, context, nextResolve) => {
    const qIdx = specifier.indexOf('?');
    const base = specifier.slice(0, qIdx);
    if (!base) {
        return null;
    }
    const query = new URLSearchParams(specifier.slice(qIdx + 1));
    const kind = query.has('worker')
        ? query.has('url')
            ? 'worker-url'
            : 'worker'
        : query.has('raw')
            ? 'raw'
            : query.has('inline')
                ? 'inline'
                : query.has('url')
                    ? 'url'
                    : null;
    if (!kind) {
        return null; // unknown query → legacy behavior
    }
    const cached = queryStubCache.get(specifier);
    if (cached) {
        return cached;
    }
    // Resolve the base specifier: Node's standard resolution first (covers bare
    // package subpaths, relative paths, file: URLs), then the full magic path
    // (vite aliases, #lib, package handling) as fallback.
    let baseUrl = null;
    try {
        baseUrl = (await nextResolve(base, context)).url;
    }
    catch {
        try {
            baseUrl = (await resolveImpl(base, context, nextResolve)).url;
        }
        catch {
            return null; // unresolvable → let the legacy path report the error
        }
    }
    if (!baseUrl) {
        return null;
    }
    let stub;
    if (kind === 'worker') {
        stub = WORKER_STUB_SOURCE;
    }
    else if (kind === 'worker-url' || kind === 'url') {
        stub = `export default ${JSON.stringify(baseUrl)}\n`;
    }
    else {
        // ?raw / ?inline: the file contents as a string. A non-file base (remote,
        // virtual) has no contents — fall through to legacy resolution.
        if (!baseUrl.startsWith('file://')) {
            return null;
        }
        let content;
        try {
            content = await fs.readFile(fileURLToPath(baseUrl), 'utf-8');
        }
        catch {
            return null; // unreadable → legacy path surfaces a readable error
        }
        stub = `export default ${JSON.stringify(content)}\n`;
    }
    // Stub files live under the cache dir (coverage-excluded), named by the
    // specifier hash so the same specifier always maps to the same module.
    const hash = crypto.createHash('sha256').update(specifier).digest('hex').slice(0, 16);
    const stubPath = path.join(getCwd(), CACHE_DIR, 'virtual-stubs', `${hash}.mjs`);
    if (!(await fs.exists(stubPath))) {
        await fs.mkdirp(path.dirname(stubPath));
        await writeAtomic(stubPath, stub);
    }
    const result = { url: pathToFileURL(stubPath).href, shortCircuit: true };
    queryStubCache.set(specifier, result);
    return result;
};
// Resolve a $app/* import to the built-in shims directory.
// Returns the absolute shim path or null if no shim exists.
const resolveAppImport = async (importPath) => {
    const loaderDir = path.dirname(new URL(import.meta.url).pathname);
    // loaderDir is .../bin/lib - go up two levels to reach .../src or .../dist
    const shimsDir = path.join(loaderDir, '..', '..', 'lib', 'svelte', 'shims', '$app');
    const shimPath = path.join(shimsDir, importPath.slice(5));
    const withExtensions = ['.ts', '.js', '/index.ts', '/index.js'];
    for (const ext of withExtensions) {
        if (await fs.exists(shimPath + ext)) {
            return shimPath + ext;
        }
    }
    return null;
};
// SvelteKit 3 `$app/env/private` and `$app/env/public` are generated per
// project from src/env.ts (defineEnvVars) by the SvelteKit vite plugin.
// Node has no such plugin, so synthesize equivalent modules: one export per
// declared variable, reading process.env at module-evaluation time.
let envVarsCache = null;
let envVarsCacheRoot = null;
const parseEnvVars = async (rootDir) => {
    if (envVarsCache !== null && envVarsCacheRoot === rootDir) {
        return envVarsCache;
    }
    const candidates = [path.join(rootDir, 'src', 'env.ts'), path.join(rootDir, 'src', 'env.js')];
    for (const envPath of candidates) {
        if (!(await fs.exists(envPath))) {
            continue;
        }
        const src = await fs.readFile(envPath, 'utf-8');
        const marker = src.indexOf('defineEnvVars');
        if (marker === -1) {
            continue;
        }
        const open = src.indexOf('{', marker);
        if (open === -1) {
            continue;
        }
        // Scan to the matching closing brace
        let depth = 0;
        let end = -1;
        for (let i = open; i < src.length; i++) {
            if (src[i] === '{') {
                depth++;
            }
            else if (src[i] === '}') {
                depth--;
                if (depth === 0) {
                    end = i;
                    break;
                }
            }
        }
        if (end === -1) {
            continue;
        }
        // Extract the TOP-LEVEL keys of the object (skip nested keys like the
        // `public: true` inside per-variable option objects)
        const body = src.slice(open + 1, end);
        const keys = [];
        let d = 0;
        for (let i = 0; i < body.length; i++) {
            const c = body[i];
            if (c === '{' || c === '[') {
                d++;
            }
            else if (c === '}' || c === ']') {
                d--;
            }
            else if (d === 0 && c && /[A-Za-z_$]/.test(c)) {
                const m = /^[A-Za-z_$][\w$]*/.exec(body.slice(i));
                if (m) {
                    const after = body.slice(i + m[0].length);
                    const ws = after.match(/^\s*/)?.[0] ?? '';
                    if (after[ws.length] === ':') {
                        keys.push(m[0]);
                    }
                    i += m[0].length - 1;
                }
            }
        }
        envVarsCache = {
            private: keys.filter(k => !k.startsWith('PUBLIC_')),
            public: keys.filter(k => k.startsWith('PUBLIC_')),
        };
        envVarsCacheRoot = rootDir;
        return envVarsCache;
    }
    return null;
};
const resolveAppEnvSubpath = async (importPath, sourceFilePath) => {
    if (importPath !== '$app/env/private' && importPath !== '$app/env/public') {
        return null;
    }
    try {
        const sourceDir = path.dirname(sourceFilePath);
        const rootDir = await findProjectRoot(sourceDir);
        const vars = await parseEnvVars(rootDir);
        if (!vars) {
            return null;
        }
        const names = importPath.endsWith('public') ? vars.public : vars.private;
        const source = names.length
            ? names.map(n => `export const ${n} = process.env.${n};`).join('')
            : '';
        // Synthesize the module as a real temp file: a `data:` URL would end up
        // in V8 coverage data and crash c8's file-URL source-map normalization.
        const modulePath = path.join(rootDir, 'node_modules', '@magic-env', importPath.endsWith('public') ? 'public.mjs' : 'private.mjs');
        const written = await writeTempFile(modulePath, source);
        return pathToFileURL(written).href;
    }
    catch {
        return null;
    }
};
// Node's default ESM conditions resolve the bare `svelte` import to the server
// entry (the `default` condition of svelte's package exports), but this
// framework always mounts components with the client runtime. Svelte's runtime
// state (component_context for setContext/getContext, listeners, ...) lives in
// per-module globals, so the whole test graph must share a single client
// instance. When svelte's exports declare a `browser` condition for the
// corresponding subpath (the client variant), resolve to that file instead.
// Driven by svelte's own exports map so it adapts to future svelte versions.
let svelteExportsCache;
const resolveSvelteBrowserTarget = async (specifier) => {
    if (specifier !== 'svelte' && !specifier.startsWith('svelte/')) {
        return null;
    }
    if (svelteExportsCache === undefined) {
        try {
            const pkgPath = path.join(process.cwd(), 'node_modules', 'svelte', 'package.json');
            const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
            svelteExportsCache = is.objectNative(pkg.exports)
                ? pkg.exports
                : null;
        }
        catch {
            svelteExportsCache = null;
        }
    }
    const exportsMap = svelteExportsCache;
    if (!exportsMap) {
        return null;
    }
    const exportsKey = specifier === 'svelte' ? '.' : `.${specifier.slice('svelte'.length)}`;
    const entry = exportsMap[exportsKey];
    if (is.objectNative(entry)) {
        const browser = entry.browser;
        if (is.str(browser)) {
            return path.join(process.cwd(), 'node_modules', 'svelte', browser);
        }
    }
    return null;
};
/*
 * The shared "is this exports entry svelte-only?" gate, used by BOTH
 * resolveRealPackageEntry's guard and the unscoped svelte-only mirror below —
 * they must never drift (one answers the resolution verdict for the cache
 * path, the other performs the hijack for the Node-failure path).
 *
 * Only NODE's conditions disqualify the hijack (import/node/require/default):
 * a package declaring one of them resolves fine under Node and must keep its
 * normal resolution. `browser` and `module` are bundler-only conditions —
 * Node ignores them, so a {svelte, browser} or {svelte, module} package still
 * fails under Node and IS hijacked (compiling its svelte entry is the only
 * way it can load at all).
 *
 * NOTE: the collector-side resolvePackageExport uses a deliberately DIFFERENT
 * list (it includes module/browser as server-safe) — it picks a JS entry for
 * re-export analysis, not a resolution verdict. See the comment there.
 */
const SERVER_SIDE_CONDITIONS = ['import', 'node', 'require', 'default'];
const isSvelteOnlyConditions = (root) => {
    if (!is.objectNative(root)) {
        return false;
    }
    const obj = root;
    return is.str(obj.svelte) && !SERVER_SIDE_CONDITIONS.some(cond => cond in obj);
};
// Resolve a bare package specifier to an entry file of the REAL node_modules
// package (not the cache's partial mirror). Handles the exports map (import /
// module / browser / default conditions) with main/module fallbacks. Returns
// null when nothing resolvable is found so callers can fall back.
const resolveRealPackageEntry = async (specifier) => {
    const parts = specifier.split('/');
    const isScoped = specifier.startsWith('@');
    const pkgName = isScoped ? parts.slice(0, 2).join('/') : parts[0];
    const subpath = isScoped ? parts.slice(2).join('/') : parts.slice(1).join('/');
    if (!pkgName) {
        return null;
    }
    const pkgDir = path.join(process.cwd(), 'node_modules', pkgName);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!(await fs.exists(pkgJsonPath))) {
        return null;
    }
    let pkg;
    try {
        pkg = JSON.parse(await fs.readFile(pkgJsonPath, 'utf-8'));
    }
    catch {
        return null;
    }
    const pick = (value) => {
        if (is.str(value)) {
            return value;
        }
        if (is.objectNative(value)) {
            const obj = value;
            for (const cond of ['import', 'module', 'browser', 'default']) {
                if (cond in obj) {
                    const picked = pick(obj[cond]);
                    if (picked) {
                        return picked;
                    }
                }
            }
        }
        return null;
    };
    // A svelte-only exports entry is not resolvable by Node — Node rejects
    // such exports maps (ERR_PACKAGE_PATH_NOT_EXPORTED). It must not be
    // silently resolved through the main/module fallback here either: the
    // resolve hook's svelte-only mirror (below) compiles the svelte entry
    // instead, and both paths share the isSvelteOnlyConditions gate so they
    // can never disagree on what is "svelte-only" (.plans/COMPONENTS.md, P1).
    let rel = null;
    const exportsMap = pkg.exports;
    if (is.objectNative(exportsMap)) {
        const obj = exportsMap;
        const key = subpath ? `./${subpath}` : '.';
        if (key in obj) {
            if (!subpath && isSvelteOnlyConditions(obj[key])) {
                return null;
            }
            rel = pick(obj[key]);
        }
    }
    if (!rel && !subpath) {
        rel = pick(pkg.module) || pick(pkg.main);
    }
    if (!rel) {
        return null;
    }
    const candidates = [path.join(pkgDir, rel)];
    if (rel.endsWith('.js')) {
        candidates.push(path.join(pkgDir, rel.slice(0, -3) + '.ts'));
        candidates.push(path.join(pkgDir, rel.slice(0, -3) + '.mjs'));
    }
    for (const candidate of candidates) {
        if (await fs.exists(candidate)) {
            return candidate;
        }
    }
    return null;
};
/**
 * Resolve a RELATIVE specifier whose parent lives inside CACHE_DIR against
 * the original source location. The cache layout mirrors the source layout
 * (getCacheRelPath: `cwd-relative` under CACHE_DIR, `node_modules_processed`
 * for the node_modules mirror), so a sibling that doesn't exist in the cache
 * (e.g. `../stateLock.js` from CACHE_DIR/test/lib/state/) maps 1:1 back into
 * the real tree.
 *
 * Without this, collector-transformed test files (written to CACHE_DIR by
 * readRecursive.importFile when resolveSvelteOnlyExports rewrites them) lose
 * all of their relative imports: Node resolves them against the cache dir,
 * finds nothing, and the whole test file fails with ERR_MODULE_NOT_FOUND.
 *
 * Returns the resolved source path, or null when the parent is not a
 * mappable cache path (e.g. 'outside/' anchored absolute paths) or the
 * target does not exist — the caller falls through to normal resolution.
 */
const resolveCacheRelative = async (parentURL, specifier) => {
    const cacheRoot = path.join(process.cwd(), CACHE_DIR);
    const cacheRelDir = path.relative(cacheRoot, path.dirname(new URL(parentURL).pathname));
    if (cacheRelDir === 'outside' || cacheRelDir.startsWith('outside' + path.sep)) {
        return null;
    }
    let sourceDir;
    if (cacheRelDir === 'node_modules_processed') {
        sourceDir = path.join(process.cwd(), 'node_modules');
    }
    else if (cacheRelDir.startsWith('node_modules_processed' + path.sep)) {
        const relDir = path.dirname(cacheRelDir.slice('node_modules_processed'.length + 1));
        sourceDir = path.join(process.cwd(), 'node_modules', ...relDir.split(path.sep));
    }
    else {
        sourceDir = path.join(process.cwd(), cacheRelDir);
    }
    const base = path.resolve(sourceDir, specifier);
    const candidates = [
        base,
        base + '.ts',
        base + '.js',
        base + '.mjs',
        base + '.svelte.ts',
        base + '.svelte.js',
        base + '.svelte',
        base.replace(/\.js$/, '.ts'),
        base.replace(/\.js$/, '.mjs'),
        path.join(base, 'index.ts'),
        path.join(base, 'index.js'),
        path.join(base, 'index.mjs'),
        path.join(base, 'index.svelte.ts'),
        path.join(base, 'index.svelte.js'),
        path.join(base, 'index.svelte'),
    ];
    for (const candidate of [...new Set(candidates)]) {
        if (await fs.exists(candidate)) {
            return candidate;
        }
    }
    return null;
};
// Cache for the unscoped svelte-only-package check (P1): the answer for a
// package name cannot change during a run, and the resolve hook runs for
// EVERY bare import in EVERY worker — re-reading each package.json every
// time would tax the whole module graph for a one-bit answer.
const svelteOnlyPackageCache = new Map();
// Resolve a package's `svelte`-condition target to an importable URL. Raw
// .svelte sources must be compiled first (the load hook has no handler for
// .svelte URLs). Plain JS/TS entries — the svelte-easy-crop barrel shape
// (`svelte` -> index.js -> imports .svelte) — are returned as-is: Node
// loads them natively and their inner .svelte/.svelte.js imports go through
// the resolve+load hooks below. Compiling a plain JS barrel as a Svelte
// component would turn its source code into template text.
const svelteTargetToImportUrl = async (sveltePath) => {
    if (sveltePath.endsWith('.svelte')) {
        return compileSvelteFile(sveltePath);
    }
    return pathToFileURL(sveltePath).href;
};
const resolveSvelteOnlyUnscopedPackage = async (specifier) => {
    const cached = svelteOnlyPackageCache.get(specifier);
    if (cached !== undefined) {
        return cached;
    }
    let entry = null;
    try {
        const nodeModulesPath = path.join(process.cwd(), 'node_modules', specifier);
        const pkgPath = path.join(nodeModulesPath, 'package.json');
        if (await fs.exists(pkgPath)) {
            const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
            const root = pkg.exports?.['.'];
            if (isSvelteOnlyConditions(root)) {
                const sveltePath = path.join(nodeModulesPath, root.svelte);
                if (await fs.exists(sveltePath)) {
                    entry = sveltePath;
                }
            }
        }
    }
    catch {
        // unparsable package.json — treat as "not svelte-only", fall through
    }
    svelteOnlyPackageCache.set(specifier, entry);
    return entry;
};
const resolveImpl = async (specifier, context, nextResolve) => {
    try {
        // Handle virtual: scheme (e.g. virtual:paraglide/<hash>/messages/_index.js)
        // used by vite plugins like paraglide-js to generate virtual modules.
        if (specifier.startsWith('virtual:')) {
            return await handleVirtualModule(specifier);
        }
        // Absolute remote URL imports (specifiers rewritten by
        // rewriteRemoteSource, or explicit http(s) imports): materialize directly.
        if (/^https?:\/\//.test(specifier)) {
            return { url: await materializeRemoteModule(specifier), shortCircuit: true };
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
            const queryHandled = await resolveQueryImport(specifier, context, nextResolve);
            if (queryHandled) {
                return queryHandled;
            }
        }
        // svelte runtime: prefer the `browser` (client) variant so that dependencies
        // importing bare `svelte` (e.g. svelte-maplibre's context.svelte.js)
        // share the client runtime instance used by mount() - a single
        // component_context for setContext/getContext.
        if (specifier === 'svelte' || specifier.startsWith('svelte/')) {
            const browserTarget = await resolveSvelteBrowserTarget(specifier);
            if (browserTarget && (await fs.exists(browserTarget))) {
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
            return { url: await materializeRemoteModule(absolute), shortCircuit: true };
        }
        // Direct handling of $app imports - resolve to built-in shims
        if (specifier.startsWith('$app')) {
            const resolved = await resolveAppImport(specifier);
            if (resolved) {
                return { url: pathToFileURL(resolved).href, shortCircuit: true };
            }
            // SvelteKit 3 env subpaths (generated per project from src/env.ts)
            if (context.parentURL) {
                const envUrl = await resolveAppEnvSubpath(specifier, new URL(context.parentURL).pathname);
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
            const entry = await resolveRealPackageEntry(specifier);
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
            const sourcePath = await resolveCacheRelative(context.parentURL, specifier);
            if (sourcePath) {
                if (sourcePath.endsWith('.svelte')) {
                    const importUrl = await compileSvelteFile(sourcePath);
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
            if (await fs.exists(tsPath)) {
                return { url: tsUrl, shortCircuit: true };
            }
        }
        // Handle .js -> .ts conversion for imports without compiled JS
        if (specifier.endsWith('.js') && context.parentURL) {
            const parentDir = path.dirname(new URL(context.parentURL).pathname);
            const jsPath = path.resolve(parentDir, specifier);
            const tsPath = jsPath.slice(0, -3) + '.ts';
            if (await fs.exists(tsPath)) {
                return nextResolve(specifier.replace(/\.js$/, '.ts'), context);
            }
        }
        // Try alias resolution — skip if parent is already being loaded (prevents circular deps)
        if (context.parentURL) {
            try {
                if (currentlyLoading.has(context.parentURL)) {
                    return nextResolve(specifier, context);
                }
                const aliasResolved = await resolveAlias(specifier, new URL(context.parentURL).pathname, {
                    includeShims: true,
                });
                if (aliasResolved) {
                    // Remote URL alias target (e.g. a custom engine build served over
                    // http/https): materialize it as a local cached file (see
                    // materializeRemoteModule) so coverage never sees non-file URLs.
                    if (/^https?:\/\//.test(aliasResolved)) {
                        return { url: await materializeRemoteModule(aliasResolved), shortCircuit: true };
                    }
                    // Check if resolved path exists, try extensions if not
                    const withExtensions = ['', '.ts', '.svelte.ts', '.js', '/index.ts', '/index.js'];
                    for (const ext of withExtensions) {
                        if (await fs.exists(aliasResolved + ext)) {
                            return await returnFileUrl(aliasResolved + ext);
                        }
                    }
                    return await returnFileUrl(aliasResolved);
                }
            }
            catch (e) {
                log.error('Error', e);
            }
        }
        // Handle .svelte files
        if (svelteAvailable && specifier.endsWith('.svelte') && context.parentURL) {
            let resolvedPath;
            if (specifier.startsWith('file://')) {
                resolvedPath = specifier.replace('file://', '');
            }
            else {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                resolvedPath = path.resolve(parentDir, specifier);
            }
            if (await fs.exists(resolvedPath)) {
                const importUrl = await compileSvelteFile(resolvedPath);
                if (importUrl) {
                    return { url: importUrl, shortCircuit: true };
                }
            }
        }
        // Handle .svelte.js files with Svelte 5 runes
        if (svelteAvailable && specifier.endsWith('.svelte.js') && context.parentURL) {
            // Handle file:// URL specifiers (e.g. from compiled component imports)
            let resolvedPath;
            if (specifier.startsWith('file://')) {
                resolvedPath = new URL(specifier).pathname;
            }
            else {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                resolvedPath = path.resolve(parentDir, specifier);
            }
            if (await fs.exists(resolvedPath)) {
                const source = await fs.readFile(resolvedPath, 'utf-8');
                const hasRune = hasSvelteRunes(source);
                if (hasRune) {
                    const dedupKey = resolvedPath;
                    const existing = svelteJsPendingPromises.get(dedupKey);
                    if (existing) {
                        return existing;
                    }
                    const compilePromise = (async () => {
                        const compiler = await getCompileModule();
                        const result = compiler.compileModule(source, { filename: resolvedPath });
                        const jsCode = String(result.js.code);
                        const processed = await processImports(jsCode, resolvedPath);
                        const transformed = transformForNode(processed, resolvedPath);
                        const importUrl = pathToFileURL(await writeTempFile(resolvedPath, transformed)).href;
                        return { url: importUrl, shortCircuit: true };
                    })();
                    svelteJsPendingPromises.set(dedupKey, compilePromise);
                    compilePromise.then(() => svelteJsPendingPromises.delete(dedupKey), () => svelteJsPendingPromises.delete(dedupKey));
                    return compilePromise;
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
        if (svelteAvailable &&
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
            const sveltePath = await resolveSvelteOnlyUnscopedPackage(specifier);
            if (sveltePath) {
                const importUrl = await svelteTargetToImportUrl(sveltePath);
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
            if (await fs.exists(pkgPath)) {
                const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
                if (svelteAvailable && pkg.exports?.['.']?.svelte && !pkg.exports?.['.']?.import) {
                    const sveltePath = path.join(nodeModulesPath, pkg.exports['.'].svelte);
                    if (await fs.exists(sveltePath)) {
                        const importUrl = await svelteTargetToImportUrl(sveltePath);
                        if (importUrl) {
                            return { url: importUrl, shortCircuit: true };
                        }
                    }
                }
                if (pkg.exports) {
                    const parts = specifier.split('/');
                    const subpath = parts.slice(2).join('/');
                    for (const [key, val] of Object.entries(pkg.exports)) {
                        if (key !== '.' && is.str(val)) {
                            const keyWithoutExt = key.replace(/\.js$/, '').replace(/\.mjs$/, '');
                            const subpathWithoutExt = subpath.replace(/\.js$/, '').replace(/\.mjs$/, '');
                            if (key === `./${subpath}` ||
                                key === `./${subpath}.js` ||
                                keyWithoutExt === `./${subpathWithoutExt}`) {
                                const jsPath = path.join(nodeModulesPath, val);
                                if (await fs.exists(jsPath)) {
                                    return { url: pathToFileURL(jsPath).href, shortCircuit: true };
                                }
                            }
                        }
                    }
                }
            }
        }
        // Handle relative imports without extension - check .svelte
        if (svelteAvailable &&
            specifier.startsWith('.') &&
            !specifier.endsWith('.ts') &&
            !specifier.endsWith('.js') &&
            !specifier.endsWith('.mjs')) {
            if (context.parentURL) {
                const parentDir = path.dirname(new URL(context.parentURL).pathname);
                const sveltePath = path.resolve(parentDir, specifier + '.svelte');
                const svelteTsPath = path.resolve(parentDir, specifier + '.svelte.ts');
                const svelteJsPath = path.resolve(parentDir, specifier + '.svelte.js');
                const sveltePathExists = await fs.exists(sveltePath);
                const svelteTsPathExists = await fs.exists(svelteTsPath);
                const svelteJsPathExists = await fs.exists(svelteJsPath);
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
                    const importUrl = await compileSvelteFile(finalSveltePath);
                    if (importUrl) {
                        return { url: importUrl, shortCircuit: true };
                    }
                }
                const tsPath = path.resolve(parentDir, specifier + '.ts');
                const jsPath = path.resolve(parentDir, specifier + '.js');
                if (await fs.exists(tsPath)) {
                    return { url: pathToFileURL(tsPath).href, shortCircuit: true };
                }
                if (await fs.exists(jsPath)) {
                    return { url: pathToFileURL(jsPath).href, shortCircuit: true };
                }
            }
        }
        // Handle explicit .ts imports (e.g., import './file.ts')
        if (specifier.endsWith('.ts') && context.parentURL) {
            const parentDir = path.dirname(new URL(context.parentURL).pathname);
            const tsPath = path.resolve(parentDir, specifier);
            if (await fs.exists(tsPath)) {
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
                pkgJsonPath = await findNearestPackageJson(new URL(context.parentURL).pathname);
            }
            else {
                pkgJsonPath = path.resolve(process.cwd(), 'package.json');
            }
            const resolved = await resolveImportMapSpecifier(specifier, pkgJsonPath);
            if (resolved) {
                return await returnFileUrl(resolved);
            }
        }
    }
    catch (e) {
        log.error('Error resolving file', e);
        throw e;
    }
    return nextResolve(specifier, context);
};
const resolveDollarLibImports = async (code, filePath) => {
    const imports = extractImportsSync(code);
    const dollarImports = imports.filter(i => {
        if (!i.source) {
            return false;
        }
        return i.source.startsWith('$lib') || i.source.startsWith('$app');
    });
    if (dollarImports.length === 0) {
        return code;
    }
    const replacements = [];
    const parentDir = path.dirname(filePath);
    for (const imp of dollarImports) {
        let resolved;
        if (imp.source.startsWith('$app')) {
            // Resolve $app imports directly to built-in shims
            resolved = await resolveAppImport(imp.source);
        }
        else {
            resolved = await resolveAlias(imp.source, parentDir, { includeShims: true });
        }
        if (resolved) {
            replacements.push({
                original: imp.originalText || `import { ${imp.specifiers} } from '${imp.source}'`,
                replacement: `import ${imp.specifiers} from '${pathToFileURL(resolved).href}'`,
            });
        }
    }
    for (const { original, replacement } of replacements) {
        code = code.replace(original, replacement);
    }
    return code;
};
export const load = async (url, context, nextLoad) => {
    const id = traceStart(`tsLoader.load ${url.split('/').pop() || url}`);
    try {
        return await loadImpl(url, context, nextLoad);
    }
    finally {
        traceEnd(id);
    }
};
const loadImpl = async (url, context, nextLoad) => {
    // Track file loading to prevent circular dependency hangs
    const wasLoading = currentlyLoading.has(url);
    currentlyLoading.add(url);
    try {
        return await loadImplInner(url, context, nextLoad);
    }
    finally {
        // Only remove if it wasn't already being tracked (prevents clearing for nested loads)
        if (!wasLoading) {
            currentlyLoading.delete(url);
        }
    }
};
const loadImplInner = async (url, context, nextLoad) => {
    // Remote URL modules (vite aliases pointing at an http/https build, e.g. a
    // custom three engine): fetch the source and serve it as an ES module.
    if (/^https?:\/\//.test(url)) {
        const source = await fetchRemoteModule(url);
        return { format: 'module', source, shortCircuit: true };
    }
    if (url.includes('/magic/util/test/src/') && url.endsWith('.js')) {
        const tsUrl = url.replace(/\.js$/, '.ts');
        const filePath = tsUrl.replace('file://', '');
        if (await fs.exists(filePath)) {
            const source = await fs.readFile(filePath, 'utf-8');
            return { format: 'module', source, shortCircuit: true };
        }
    }
    if (svelteAvailable && url.endsWith('.svelte.ts')) {
        const filePath = url.replace('file://', '');
        if (await fs.exists(filePath)) {
            const source = await fs.readFile(filePath, 'utf-8');
            const withResolvedImports = await resolveDollarLibImports(source, filePath);
            const transpiled = await cachedTranspile(withResolvedImports);
            try {
                const compiler = await getCompileModule();
                const result = compiler.compileModule(transpiled, { filename: filePath });
                return {
                    format: 'module',
                    source: result.js.code,
                    shortCircuit: true,
                };
            }
            catch {
                // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                // Fall back to TypeScript transpilation only
                return {
                    format: 'module',
                    source: transpiled,
                    shortCircuit: true,
                };
            }
        }
    }
    if (svelteAvailable && url.endsWith('.svelte.js')) {
        const filePath = url.replace('file://', '');
        if (await fs.exists(filePath)) {
            const source = await fs.readFile(filePath, 'utf-8');
            // Files under the compile cache (compiled components and the
            // node_modules_processed mirror) were already processed for node when
            // written (processImports + transformForNode: $lib/#lib imports resolved
            // to file: URLs, TypeScript stripped). Serve them verbatim: re-running
            // resolveDollarLibImports + cachedTranspile here produces a
            // different (longer) in-memory source than the on-disk file, so V8
            // coverage offsets (taken against the in-memory source) get remapped
            // with the on-disk file's source map and show up as phantom uncovered
            // statements/branches/functions, including ranges past EOF.
            if (filePath.startsWith(path.join(getCwd(), CACHE_DIR) + path.sep) ||
                filePath.startsWith(path.join(getCwd(), CACHE_DIR, 'node_modules_processed') + path.sep)) {
                return {
                    format: 'module',
                    source,
                    shortCircuit: true,
                };
            }
            const withResolvedImports = await resolveDollarLibImports(source, filePath);
            const transpiled = await cachedTranspile(withResolvedImports);
            try {
                const compiler = await getCompileModule();
                const result = compiler.compileModule(transpiled, { filename: filePath });
                return {
                    format: 'module',
                    source: result.js.code,
                    shortCircuit: true,
                };
            }
            catch {
                // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                // Fall back to TypeScript transpilation only
                return {
                    format: 'module',
                    source: transpiled,
                    shortCircuit: true,
                };
            }
        }
    }
    if (url.endsWith('.ts') && !url.includes('/magic/util/test/src/')) {
        const filePath = url.replace('file://', '');
        if (await fs.exists(filePath)) {
            const source = await fs.readFile(filePath, 'utf-8');
            const withResolvedImports = await resolveDollarLibImports(source, filePath);
            const transpiled = await cachedTranspile(withResolvedImports);
            // No in-memory preamble (e.g. a globalThis.addEventListener shim): the
            // loader-init armDomLazy() sets up the DOM globals (eager build by
            // default), and any in-memory-only prefix would shift V8 coverage offsets
            // for c8 (c8 remaps against the on-disk file, which has no such prefix),
            // showing up as phantom uncovered import lines.
            return {
                format: 'module',
                source: transpiled,
                shortCircuit: true,
            };
        }
    }
    if (url.endsWith('.mjs')) {
        const filePath = url.replace('file://', '');
        if (await fs.exists(filePath)) {
            const source = await fs.readFile(filePath, 'utf-8');
            const hasTypeScript = source.includes('import type') ||
                source.includes(' as const') ||
                source.includes(' as ') ||
                source.includes('satisfies') ||
                source.includes('declare ');
            if (hasTypeScript) {
                const transpiled = await cachedTranspile(source);
                return { format: 'module', source: transpiled, shortCircuit: true };
            }
        }
    }
    if (url.endsWith('.css')) {
        return { format: 'module', source: 'export default ""', shortCircuit: true };
    }
    return nextLoad(url, context);
};
//# sourceMappingURL=tsLoader.js.map
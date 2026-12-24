import crypto from 'node:crypto';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR, getCwd } from '../../constants.js';
import { hasSvelteRunes, extractImportsSync } from '../../lib/svelte/compile/astParse.js';
import { computeTempPath } from '../../lib/svelte/compile/tempFiles.js';
import { traceStart, traceEnd } from '../../lib/trace/timing.js';
import { callBridge } from './sync/bridge.js';
import { resolveAliasSync, findProjectRootSync } from './sync/syncAliases.js';
import { fileExists, mkdirpSync, readText, writeTextAtomic } from './sync/syncFs.js';
import { cachedTranspileSync } from './sync/syncTranspile.js';
/**
 * The Svelte/TypeScript loader hooks — the SYNCHRONOUS flavor.
 *
 * Node 26 runtime-deprecates `module.register()` (DEP0205) and points at
 * `module.registerHooks()` as the replacement. registerHooks only accepts
 * synchronous hook functions, so this module is written sync-through:
 *
 *   - every fs probe is a node:fs *Sync call (bin/lib/sync/syncFs.ts),
 *   - TypeScript transpilation is synchronous by nature (TS 7 runs the
 *     compiler in a native process — lib/tsApi) behind a sync disk cache
 *     with the SAME key scheme as the async transpile cache,
 *   - svelte's compileModule is synchronous and lazily require()d (ESM
 *     require works without top-level await),
 *   - the genuinely async work — vite config imports, remote http(s)
 *     modules, and full .svelte compiles on a cache miss — runs in a helper
 *     worker thread (bin/lib/sync/bridge.ts) that hosts the existing async
 *     pipeline unchanged; the hook blocks on it with Atomics.wait, the same
 *     wall-clock behavior the async loader had (the importing thread waited
 *     for its loader thread).
 *
 * Sync hooks run IN the importing thread, so the concurrency machinery the
 * async loader needed (loader-thread promise dedup, write queue, circular-
 * import hang guards) has no counterpart here — a sync hook cannot overlap
 * with itself, and caches are plain per-thread maps.
 *
 * The hooks also see CommonJS `require()` resolution (the async loader never
 * did). Custom transformations are gated to ESM contexts (the `import`
 * condition / non-commonjs format): CJS keeps Node's native behavior
 * (including native type stripping for require('./x.ts')).
 */
// Svelte is optional - only required when .svelte files are tested. The
// availability probe is a synchronous resolution check; the compiler itself
// is require()d lazily on first use (a cache-warm process never loads it).
let svelteAvailable = false;
try {
    createRequire(import.meta.url).resolve('svelte/compiler');
    svelteAvailable = true;
}
catch {
    // svelte not installed, svelte-specific blocks will be skipped
}
let svelteCompiler = null;
const getSvelteCompilerSync = () => {
    if (!svelteAvailable) {
        return null;
    }
    if (!svelteCompiler) {
        try {
            // require(esm): svelte/compiler has no top-level await, so Node
            // evaluates it synchronously.
            svelteCompiler = createRequire(import.meta.url)('svelte/compiler');
        }
        catch {
            return null;
        }
    }
    return svelteCompiler;
};
// Empty module served for `virtual:` scheme imports (vite/paraglide virtual
// modules): a real URL Node cannot resolve, so an empty placeholder keeps
// the import graph alive. Sits next to this file (bin/lib/empty-module.js).
const EMPTY_MODULE_URL = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'empty-module.js')).href;
const handleVirtualModuleSync = () => ({
    url: EMPTY_MODULE_URL,
    shortCircuit: true,
});
// ---------------------------------------------------------------------------
// Bridge-backed async work (remote modules, svelte compiles, rune compiles)
// ---------------------------------------------------------------------------
// Remote URL modules (vite aliases pointing at an http/https build, e.g. a
// custom three engine): materialize them as local cached files via the
// bridge worker (the fetch itself is async by nature). The fetch, the
// relative-specifier rewrite and the CACHE_DIR/remote cache live in
// lib/remote/remoteModules.ts — shared with any async caller.
const remoteModuleCache = new Map();
const bridgeRemoteModule = (remoteUrl) => {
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
const svelteCompileMemo = new Map();
const compileSvelteFileSync = (filePath) => {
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
const svelteJsCompileMemo = new Map();
const compileSvelteJsSync = (resolvedPath, source) => {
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
const returnFileUrlSync = (filePath) => {
    if (svelteAvailable && filePath.endsWith('.svelte')) {
        const importUrl = compileSvelteFileSync(filePath);
        if (importUrl) {
            return { url: importUrl, shortCircuit: true };
        }
    }
    return { url: pathToFileURL(filePath).href, shortCircuit: true };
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
const resolveQueryImportSync = (specifier, context, nextResolve) => {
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
        baseUrl = nextResolve(base, context).url;
    }
    catch {
        try {
            baseUrl = resolveSync(base, context, nextResolve).url;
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
            content = readText(fileURLToPath(baseUrl));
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
    if (!fileExists(stubPath)) {
        mkdirpSync(path.dirname(stubPath));
        writeTextAtomic(stubPath, stub);
    }
    const result = { url: pathToFileURL(stubPath).href, shortCircuit: true };
    queryStubCache.set(specifier, result);
    return result;
};
// ---------------------------------------------------------------------------
// $app shims and SvelteKit env subpaths
// ---------------------------------------------------------------------------
// Resolve a $app/* import to the built-in shims directory.
// Returns the absolute shim path or null if no shim exists.
const resolveAppImportSync = (importPath) => {
    const loaderDir = path.dirname(fileURLToPath(import.meta.url));
    // loaderDir is .../bin/lib - go up two levels to reach .../src or .../dist
    const shimsDir = path.join(loaderDir, '..', '..', 'lib', 'svelte', 'shims', '$app');
    const shimPath = path.join(shimsDir, importPath.slice(5));
    const withExtensions = ['.ts', '.js', '/index.ts', '/index.js'];
    for (const ext of withExtensions) {
        if (fileExists(shimPath + ext)) {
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
const parseEnvVarsSync = (rootDir) => {
    if (envVarsCache !== null && envVarsCacheRoot === rootDir) {
        return envVarsCache;
    }
    const candidates = [path.join(rootDir, 'src', 'env.ts'), path.join(rootDir, 'src', 'env.js')];
    for (const envPath of candidates) {
        if (!fileExists(envPath)) {
            continue;
        }
        const src = readText(envPath);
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
const resolveAppEnvSubpathSync = (importPath, sourceFilePath) => {
    if (importPath !== '$app/env/private' && importPath !== '$app/env/public') {
        return null;
    }
    try {
        const sourceDir = path.dirname(sourceFilePath);
        const rootDir = findProjectRootSync(sourceDir);
        const vars = parseEnvVarsSync(rootDir);
        if (!vars) {
            return null;
        }
        const names = importPath.endsWith('public') ? vars.public : vars.private;
        const source = names.length
            ? names.map(n => `export const ${n} = process.env.${n};`).join('')
            : '';
        // Synthesize the module as a real temp file: a `data:` URL would end up
        // in V8 coverage data and crash c8's file-URL source-map normalization.
        // The write goes through computeTempPath (the shared temp-file layout:
        // node_modules paths land in the node_modules_processed mirror) and an
        // atomic write, mirroring the async writeTempFile.
        const modulePath = path.join(rootDir, 'node_modules', '@magic-env', importPath.endsWith('public') ? 'public.mjs' : 'private.mjs');
        const tempFile = computeTempPath(modulePath);
        mkdirpSync(path.dirname(tempFile));
        writeTextAtomic(tempFile, source);
        return pathToFileURL(tempFile).href;
    }
    catch {
        return null;
    }
};
// ---------------------------------------------------------------------------
// Package resolution helpers
// ---------------------------------------------------------------------------
// Node's default ESM conditions resolve the bare `svelte` import to the server
// entry (the `default` condition of svelte's package exports), but this
// framework always mounts components with the client runtime. Svelte's runtime
// state (component_context for setContext/getContext, listeners, ...) lives in
// per-module globals, so the whole test graph must share a single client
// instance. When svelte's exports declare a `browser` condition for the
// corresponding subpath (the client variant), resolve to that file instead.
// Driven by svelte's own exports map so it adapts to future svelte versions.
let svelteExportsCache;
const resolveSvelteBrowserTargetSync = (specifier) => {
    if (specifier !== 'svelte' && !specifier.startsWith('svelte/')) {
        return null;
    }
    if (svelteExportsCache === undefined) {
        try {
            const pkgPath = path.join(process.cwd(), 'node_modules', 'svelte', 'package.json');
            const pkg = JSON.parse(readText(pkgPath));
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
const resolveRealPackageEntrySync = (specifier) => {
    const parts = specifier.split('/');
    const isScoped = specifier.startsWith('@');
    const pkgName = isScoped ? parts.slice(0, 2).join('/') : parts[0];
    const subpath = isScoped ? parts.slice(2).join('/') : parts.slice(1).join('/');
    if (!pkgName) {
        return null;
    }
    const pkgDir = path.join(process.cwd(), 'node_modules', pkgName);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fileExists(pkgJsonPath)) {
        return null;
    }
    let pkg;
    try {
        pkg = JSON.parse(readText(pkgJsonPath));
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
        if (fileExists(candidate)) {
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
const resolveCacheRelativeSync = (parentURL, specifier) => {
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
        if (fileExists(candidate)) {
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
const svelteTargetToImportUrlSync = (sveltePath) => {
    if (sveltePath.endsWith('.svelte')) {
        return compileSvelteFileSync(sveltePath);
    }
    return pathToFileURL(sveltePath).href;
};
const resolveSvelteOnlyUnscopedPackageSync = (specifier) => {
    const cached = svelteOnlyPackageCache.get(specifier);
    if (cached !== undefined) {
        return cached;
    }
    let entry = null;
    try {
        const nodeModulesPath = path.join(process.cwd(), 'node_modules', specifier);
        const pkgPath = path.join(nodeModulesPath, 'package.json');
        if (fileExists(pkgPath)) {
            const pkg = JSON.parse(readText(pkgPath));
            const root = pkg.exports?.['.'];
            if (isSvelteOnlyConditions(root)) {
                const sveltePath = path.join(nodeModulesPath, root.svelte);
                if (fileExists(sveltePath)) {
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
// ---------------------------------------------------------------------------
// # import-map resolution (sync twin of lib/svelte/compile/resolveImportMap)
// ---------------------------------------------------------------------------
const findNearestPackageJsonSync = (fromPath) => {
    const fallback = path.resolve(getCwd(), 'package.json');
    if (!path.isAbsolute(fromPath)) {
        return fallback;
    }
    let dir = path.dirname(fromPath);
    let stopped = false;
    while (!stopped) {
        const candidate = path.join(dir, 'package.json');
        if (fileExists(candidate)) {
            return candidate;
        }
        const parent = path.dirname(dir);
        if (parent === dir) {
            stopped = true;
        }
        else {
            dir = parent;
        }
    }
    return fallback;
};
const resolveImportMapSpecifierSync = (specifier, pkgJsonPath) => {
    if (!specifier.startsWith('#') || !fileExists(pkgJsonPath)) {
        return null;
    }
    try {
        const pkgRaw = readText(pkgJsonPath);
        const pkg = JSON.parse(pkgRaw);
        const imports = pkg.imports;
        if (!imports || !is.object(imports)) {
            return null;
        }
        let target;
        let suffix;
        // 1) Exact match: "#client": "./src/internal/client.js"
        if (is.string(imports[specifier])) {
            target = imports[specifier];
        }
        else {
            // 2) Wildcard match, longest prefix wins:
            //    "#lib/*": "./src/lib/*"
            // 3) Parent-key base-dir match, longest prefix wins:
            //    "#lib": "./src/lib/index.js" resolves "#lib/forms/Button.svelte"
            //    to "./src/lib/forms/Button.svelte"
            let bestLen = -1;
            for (const [key, value] of Object.entries(imports)) {
                if (!is.string(value)) {
                    continue;
                }
                if (key.endsWith('*')) {
                    const prefix = key.slice(0, -1);
                    if (specifier.startsWith(prefix) && prefix.length > bestLen) {
                        target = value;
                        suffix = specifier.slice(prefix.length);
                        bestLen = prefix.length;
                    }
                }
                else if (key !== specifier) {
                    const sep = key + '/';
                    if (specifier.startsWith(sep) && key.length > bestLen) {
                        target = value;
                        suffix = specifier.slice(sep.length);
                        bestLen = key.length;
                    }
                }
            }
        }
        if (!target) {
            return null;
        }
        // A file target (has extension) implies its directory as the base;
        // a directory target is used as the base directly.
        const isFile = path.extname(target) !== '';
        const local = suffix === undefined
            ? target
            : target.includes('*')
                ? target.replace('*', suffix)
                : path.join(isFile ? path.dirname(target) : target, suffix);
        const packageRoot = path.dirname(pkgJsonPath);
        const fullResolvedPath = path.resolve(packageRoot, local);
        if (fileExists(fullResolvedPath)) {
            return fullResolvedPath;
        }
        // If the resolved path has .js extension but the file is .ts, try .ts instead
        if (path.extname(fullResolvedPath) === '.js') {
            const tsPath = fullResolvedPath.slice(0, -3) + '.ts';
            if (fileExists(tsPath)) {
                return tsPath;
            }
        }
        // Try with extensions
        for (const ext of ['.svelte', '.js', '.ts']) {
            const candidate = fullResolvedPath + ext;
            if (fileExists(candidate)) {
                return candidate;
            }
        }
        // Try as directory with index
        for (const ext of ['/index.svelte', '/index.js', '/index.ts']) {
            const candidate = fullResolvedPath + ext;
            if (fileExists(candidate)) {
                return candidate;
            }
        }
        return null;
    }
    catch {
        return null;
    }
};
// ---------------------------------------------------------------------------
// The resolve hook
// ---------------------------------------------------------------------------
const resolveSync = (specifier, context, nextResolve) => {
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
            const queryHandled = resolveQueryImportSync(specifier, context, nextResolve);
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
        if (svelteAvailable && specifier.endsWith('.svelte') && context.parentURL) {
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
                const pkg = JSON.parse(readText(pkgPath));
                const exportsRoot = pkg.exports?.['.'];
                if (svelteAvailable &&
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
                if (pkg.exports) {
                    const subpath = parts.slice(2).join('/');
                    for (const [key, val] of Object.entries(pkg.exports)) {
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
// ---------------------------------------------------------------------------
// $lib/$app import rewriting inside module sources
// ---------------------------------------------------------------------------
const resolveDollarLibImportsSync = (code, filePath) => {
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
            resolved = resolveAppImportSync(imp.source);
        }
        else {
            resolved = resolveAliasSync(imp.source, parentDir, { includeShims: true });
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
// ---------------------------------------------------------------------------
// The load hook
// ---------------------------------------------------------------------------
/**
 * Append svelte's compileModule source map as an inline data-URI comment.
 *
 * The compiled code is served in memory under the ORIGINAL file's URL, so no
 * .map sidecar can sit next to it. Without a map, V8 coverage ranges (in
 * generated-code coordinates) are reported as if they were original source
 * lines — the "coverage points at comment lines" offset. Node's
 * --enable-source-maps parses inline base64 data URIs and records them in the
 * source-map cache it dumps into the NODE_V8_COVERAGE json, which is exactly
 * what the coverage converter reads (lib/coverage/v8read.ts).
 */
const withInlineSourceMap = (js) => {
    const map = js.map;
    if (!map || !map.mappings) {
        return js.code;
    }
    const b64 = Buffer.from(JSON.stringify(map), 'utf-8').toString('base64');
    return `${js.code}\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,${b64}\n`;
};
/**
 * Strip TypeScript for a compileModule input WITHOUT shifting lines.
 *
 * The TypeScript transpiler collapses lines (drops `import type` blocks and
 * other type-only syntax entirely), so positions in its output no longer
 * describe the original file — a source map built on it (svelte's
 * compileModule map) remaps V8 coverage onto wrong original lines, the
 * "coverage points at comment lines" offset. Node's own type stripper
 * replaces types with whitespace at the SAME positions, so the compileModule
 * map lands on true original coordinates. Syntax Node cannot strip (enums,
 * namespaces, ...) falls back to the TypeScript transpiler — coverage for
 * those files keeps the old (shifted) behaviour instead of failing the load.
 */
const stripTypesLinePreserving = (code) => {
    try {
        return stripTypeScriptTypes(code, { mode: 'strip' });
    }
    catch {
        return cachedTranspileSync(code);
    }
};
const loadSync = (url, context, nextLoad) => {
    // Remote URL modules (vite aliases pointing at an http/https build, e.g. a
    // custom three engine): fetch the source and serve it as an ES module.
    if (/^https?:\/\//.test(url)) {
        const result = callBridge({ type: 'remoteSource', url });
        return { format: 'module', source: result.source, shortCircuit: true };
    }
    if (url.includes('/magic/util/test/src/') && url.endsWith('.js')) {
        const tsUrl = url.replace(/\.js$/, '.ts');
        const filePath = tsUrl.replace('file://', '');
        if (fileExists(filePath)) {
            const source = readText(filePath);
            return { format: 'module', source, shortCircuit: true };
        }
    }
    if (svelteAvailable && url.endsWith('.svelte.ts')) {
        const filePath = url.replace('file://', '');
        if (fileExists(filePath)) {
            const source = readText(filePath);
            const withResolvedImports = resolveDollarLibImportsSync(source, filePath);
            const transpiled = stripTypesLinePreserving(withResolvedImports);
            const compiler = getSvelteCompilerSync();
            if (compiler) {
                try {
                    const result = compiler.compileModule(transpiled, { filename: filePath });
                    return {
                        format: 'module',
                        source: withInlineSourceMap(result.js),
                        shortCircuit: true,
                    };
                }
                catch {
                    // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                    // Fall back to TypeScript transpilation only
                }
            }
            return {
                format: 'module',
                source: transpiled,
                shortCircuit: true,
            };
        }
    }
    if (svelteAvailable && url.endsWith('.svelte.js')) {
        const filePath = url.replace('file://', '');
        if (fileExists(filePath)) {
            const source = readText(filePath);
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
            const withResolvedImports = resolveDollarLibImportsSync(source, filePath);
            const transpiled = stripTypesLinePreserving(withResolvedImports);
            const compiler = getSvelteCompilerSync();
            if (compiler) {
                try {
                    const result = compiler.compileModule(transpiled, { filename: filePath });
                    return {
                        format: 'module',
                        source: withInlineSourceMap(result.js),
                        shortCircuit: true,
                    };
                }
                catch {
                    // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                    // Fall back to TypeScript transpilation only
                }
            }
            return {
                format: 'module',
                source: transpiled,
                shortCircuit: true,
            };
        }
    }
    if (url.endsWith('.ts') && !url.includes('/magic/util/test/src/')) {
        const filePath = url.replace('file://', '');
        if (fileExists(filePath)) {
            const source = readText(filePath);
            const withResolvedImports = resolveDollarLibImportsSync(source, filePath);
            // line-preserving strip: without it the TypeScript transpiler's collapsed
            // lines shift every V8 coverage range onto wrong original lines (the
            // fallback path below reports generated coordinates as original ones,
            // which is only true when the generated source keeps the original line
            // structure)
            const transpiled = stripTypesLinePreserving(withResolvedImports);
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
        if (fileExists(filePath)) {
            const source = readText(filePath);
            const hasTypeScript = source.includes('import type') ||
                source.includes(' as const') ||
                source.includes(' as ') ||
                source.includes('satisfies') ||
                source.includes('declare ');
            if (hasTypeScript) {
                const transpiled = stripTypesLinePreserving(source);
                return { format: 'module', source: transpiled, shortCircuit: true };
            }
        }
    }
    if (url.endsWith('.css')) {
        return { format: 'module', source: 'export default ""', shortCircuit: true };
    }
    return nextLoad(url, context);
};
// ---------------------------------------------------------------------------
// Hook exports — registered via module.registerHooks() in bin/lib/registerLoader
// ---------------------------------------------------------------------------
/**
 * The synchronous resolve hook. CommonJS `require()` resolution also passes
 * through here (the async loader never saw it): the custom transformations
 * below are ESM semantics, so CJS contexts (the `require` condition without
 * `import`) go straight to the default resolver — Node's native behavior,
 * including type stripping for require('./x.ts').
 */
export const resolve = (specifier, context, nextResolve) => {
    const id = traceStart(`tsLoader.resolve ${specifier.split('/').pop() || specifier}`);
    try {
        if (context.conditions && !context.conditions.includes('import')) {
            return nextResolve(specifier, context);
        }
        return resolveSync(specifier, context, nextResolve);
    }
    finally {
        traceEnd(id);
    }
};
/**
 * The synchronous load hook. CommonJS files (format 'commonjs') keep Node's
 * native loading: the transformations below target ESM sources.
 */
export const load = (url, context, nextLoad) => {
    const id = traceStart(`tsLoader.load ${url.split('/').pop() || url}`);
    try {
        if (context.format === 'commonjs') {
            return nextLoad(url, context);
        }
        return loadSync(url, context, nextLoad);
    }
    finally {
        traceEnd(id);
    }
};
//# sourceMappingURL=tsLoader.js.map
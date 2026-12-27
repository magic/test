import path from 'node:path';
import { Worker } from 'node:worker_threads';
import fs from '@magic/fs';
import is from '@magic/types';
import { createFileSystemLayer } from 'typescript/fs';
import { ModuleKind, ModuleResolutionKind, ScriptTarget, flattenDiagnosticMessage, } from 'typescript/sync';
import { isObj } from '../guards.js';
import { getTsApi } from '../tsApi.js';
import { analyzeDts } from './analyzeDts.js';
/**
 * Virtual file name (relative to the .d.ts directory) of the probe source.
 * It never exists on disk - it is supplied through the snapshot's filesystem
 * layer (see checkDtsFileImpl).
 */
export const PROBE_FILE_NAME = '__dts_probe__.ts';
/** Shallow shape validation for a check result crossing the worker boundary. */
const isCheckResult = (v) => isObj(v) &&
    is.str(v.file) &&
    is.str(v.relFile) &&
    is.boolean(v.filePass) &&
    Array.isArray(v.fileErrors) &&
    Array.isArray(v.symbols) &&
    isObj(v.analysis);
const compilerOptions = {
    noEmit: true,
    strict: true,
    // skipLibCheck would also skip OUR target .d.ts file - keep checking on
    skipLibCheck: false,
    target: ScriptTarget.ES2022,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
};
// Cache of the project's tsconfig (its compilerOptions.types + its path).
// Re-validated per root + tsconfig mtime so long-lived processes pick up
// edits (same revalidation pattern as the per-file check cache below).
let tsconfigCache = null;
/**
 * Read the project's tsconfig.json (following `extends`) and return its
 * `compilerOptions.types` plus the config's path. The types feed the check
 * program's `types` option (without it, the project's declared @types/*
 * packages are not part of the check, so declarations that rely on them
 * fail with TS2304); the path is set as `configFilePath` because auto type
 * directives resolve relative to the tsconfig's directory.
 *
 * Missing/invalid tsconfig returns null (the caller falls back to no types,
 * the previous behavior).
 */
const loadTsconfig = (root) => {
    try {
        const tsconfigPath = path.join(root, 'tsconfig.json');
        let mtimeMs = -1;
        try {
            mtimeMs = fs.statSync(tsconfigPath).mtimeMs;
        }
        catch {
            // no tsconfig.json - mtime stays -1, the read below yields no config
        }
        if (tsconfigCache && tsconfigCache.root === root && tsconfigCache.mtimeMs === mtimeMs) {
            return tsconfigCache.config;
        }
        const api = getTsApi();
        let config = null;
        const result = api.readConfigFile(tsconfigPath);
        if (!result.error && result.config) {
            const parsed = api.parseJsonConfigFileContent(result.config, { configDirectory: root });
            config = {
                types: is.array(parsed.options.types) ? [...parsed.options.types] : [],
                configPath: tsconfigPath,
            };
        }
        tsconfigCache = { root, mtimeMs, config };
        return config;
    }
    catch {
        return null;
    }
};
/**
 * Diagnostic codes meaning "the module specifier itself cannot be resolved"
 * (as opposed to "the module exists but is missing this export", which is a
 * genuine error in the declaration).
 */
const MODULE_NOT_FOUND_CODES = new Set([2307, 2792]);
/**
 * True when every error on a symbol is a module-resolution failure. Used to
 * detect an inert ambient-module augmentation (see `isInertAugmentation`).
 */
const isOnlyModuleNotFound = (errors) => errors.length > 0 && errors.every(e => MODULE_NOT_FOUND_CODES.has(e.code));
/**
 * A `declare module "x"` inside a *module* file is a module **augmentation**,
 * not a declaration: it only attaches to `x` when `x` actually resolves. When
 * the real dependency is absent the augmentation is a no-op fallback and the
 * probe's `import ... from "x"` fails with TS2307 even though the declaration
 * is perfectly valid. Detect that so we don't report a false failure.
 *
 * It must be an ambient-module symbol (imports from an external specifier),
 * and the declaring file must be a module. In an ambient *script* file a
 * `declare module "x"` actually creates the module, so a TS2307 there is a
 * real error and is NOT inert.
 */
const isInertAugmentation = (analysis, symbol) => analysis.isModule && symbol.lines.some(pl => 'from' in pl && pl.from !== 'file');
const renderProbeLine = (line, fileSpecifier) => {
    switch (line.kind) {
        case 'importType': {
            return `import type { ${line.name} } from '${line.from === 'file' ? fileSpecifier : line.from}'`;
        }
        case 'importValue': {
            return `import { ${line.name} } from '${line.from === 'file' ? fileSpecifier : line.from}'`;
        }
        case 'sideEffectImport': {
            return `import '${line.from}'`;
        }
        case 'typeRef': {
            if (line.via === 'globalThis') {
                return `type ${line.alias} = typeof globalThis.${line.target}`;
            }
            const target = line.value ? `typeof ${line.target}` : line.target;
            // Reference generics with `any` placeholders so they can be probed
            // without concrete type arguments (no TS2314 error for generic types).
            if (!line.value && line.arity) {
                return `type ${line.alias} = ${target}<${Array.from({ length: line.arity }, () => 'any').join(', ')}>`;
            }
            return `type ${line.alias} = ${target}`;
        }
    }
};
/**
 * Build the in-memory probe source for a .d.ts file.
 * Every symbol gets its own line(s) so diagnostics can be attributed 1:1.
 */
export const buildProbe = (analysis, file) => {
    const lines = [];
    const lineOwners = new Map();
    // import specifier: sibling file, e.g. `./app` for `app.d.ts`
    const base = path.basename(file).replace(/\.d\.ts$/, '');
    const fileSpecifier = `./${base}`;
    for (const symbol of analysis.symbols) {
        for (const pl of symbol.lines) {
            lines.push(renderProbeLine(pl, fileSpecifier));
            lineOwners.set(lines.length - 1, symbol.key);
        }
    }
    // keep the probe a module file
    lines.push('export {}');
    return { text: lines.join('\n') + '\n', lineOwners };
};
const formatDiagnostic = (d, root) => {
    const message = flattenDiagnosticMessage(d, ' ');
    if (d.fileName && d.startPosition) {
        const { line, character } = d.startPosition;
        const rel = path.relative(root, d.fileName).split(path.sep).join('/');
        return {
            line: `${rel}(${line + 1},${character + 1}): error TS${d.code}: ${message}`,
            code: d.code,
        };
    }
    return { line: `error TS${d.code}: ${message}`, code: d.code };
};
/**
 * Summarize errors into a single line for a test failure message:
 * first error in full, the rest counted.
 */
export const summarizeErrors = (errors) => {
    if (errors.length === 0) {
        return 'no errors';
    }
    const first = errors[0];
    const rest = errors.length - 1;
    return rest > 0 ? `${first.line} (+${rest} more error${rest > 1 ? 's' : ''})` : first.line;
};
/**
 * The check itself: analysis + probe build + TypeScript program + diagnostics.
 * Exported for the worker entry (typeCheckWorker.ts) — the program build is a
 * synchronous multi-second block and must never run on the caller's thread
 * (see checkDtsFile below).
 */
export const checkDtsFileImpl = async (file, root) => {
    const source = await fs.readFile(file, 'utf-8');
    const analysis = analyzeDts(source, file);
    const probe = buildProbe(analysis, file);
    const probePath = path.join(path.dirname(file), PROBE_FILE_NAME);
    const projectTsconfig = loadTsconfig(root);
    const options = {
        ...compilerOptions,
        // Include the project's @types/* packages (tsconfig.json
        // compilerOptions.types) so the check matches the project's own type
        // environment. The config path anchors the auto type-directive search to
        // the project root. No tsconfig / no `types` field -> empty list (same
        // as before this change).
        types: projectTsconfig?.types ?? [],
        ...(projectTsconfig ? { configFilePath: projectTsconfig.configPath } : {}),
    };
    // The probe file never exists on disk: it is overlaid through a filesystem
    // layer on the snapshot, and the program is created inside that snapshot.
    const snapshot = getTsApi().createSnapshot({
        fileSystem: createFileSystemLayer([[probePath, probe.text]]),
        createPrograms: [{ rootFiles: [file, probePath], compilerOptions: options }],
    });
    try {
        const program = snapshot.operation.createdPrograms?.[0];
        if (!program) {
            throw new Error(`dts type-check: no program created for ${file}`);
        }
        const fileErrors = [];
        for (const d of [
            ...program.getSyntacticDiagnostics(file),
            ...program.getSemanticDiagnostics(file),
        ]) {
            fileErrors.push(formatDiagnostic(d, root));
        }
        const errorsBySymbol = new Map();
        for (const d of program.getSemanticDiagnostics(probePath)) {
            // diagnostics may point at the .d.ts itself (e.g. from the import) -
            // those are already reported by the file check; only probe-local
            // diagnostics are attributed to symbols
            if (d.fileName !== probePath) {
                continue;
            }
            const line = d.startPosition?.line ?? 0;
            const owner = probe.lineOwners.get(line);
            if (!owner) {
                continue;
            }
            errorsBySymbol.set(owner, [...(errorsBySymbol.get(owner) ?? []), formatDiagnostic(d, root)]);
        }
        const symbols = analysis.symbols.map(symbol => {
            const errors = errorsBySymbol.get(symbol.key) ?? [];
            // An inert ambient-module augmentation (module file + unresolvable target
            // whose only errors are TS2307) is a valid fallback declaration, not a
            // failure - the real dependency is simply not installed.
            const inert = errors.length > 0 && isOnlyModuleNotFound(errors) && isInertAugmentation(analysis, symbol);
            return { symbol, pass: errors.length === 0 || inert, errors };
        });
        return {
            file,
            relFile: path.relative(root, file).split(path.sep).join('/'),
            filePass: fileErrors.length === 0,
            fileErrors,
            symbols,
            analysis,
        };
    }
    finally {
        snapshot.dispose();
    }
};
/** mtime of a file, or 0 when it is missing. */
const mtimeOf = (p) => {
    try {
        return fs.statSync(p).mtimeMs;
    }
    catch {
        return 0;
    }
};
/**
 * Per-file check cache. Keyed by absolute path; entries are re-validated
 * against the file's and the project tsconfig's mtime so long-lived
 * processes see edits to either (types can change without the .d.ts file
 * changing).
 */
const cache = new Map();
let dtsWorker = null;
let dtsWorkerIdleTimer;
let nextCheckId = 1;
const pendingChecks = new Map();
/**
 * The worker's message channel keeps the parent's event loop referenced even
 * after worker.unref() — message traffic activates the channel's async
 * handles and the Worker object exposes no way to unref them (Node 24 removed
 * worker.port1/port2). The worker is therefore torn down after a quiet
 * period: the unref'd timer fires while the channel keeps the loop turning,
 * terminate() drops the channel, and the process exits. 5s outlasts the gap
 * between consecutive checks within a phase (collection, execution), so the
 * compiler stays loaded across a phase; a respawn between phases costs one
 * compiler load on the worker thread — off the main event loop either way.
 */
const DTS_WORKER_IDLE_MS = 5_000;
const clearDtsWorkerIdleTimer = () => {
    if (dtsWorkerIdleTimer) {
        clearTimeout(dtsWorkerIdleTimer);
        dtsWorkerIdleTimer = undefined;
    }
};
const terminateDtsWorker = () => {
    clearDtsWorkerIdleTimer();
    if (dtsWorker) {
        const worker = dtsWorker;
        dtsWorker = null;
        worker.terminate().catch(() => undefined);
    }
};
const scheduleDtsWorkerTeardown = () => {
    clearDtsWorkerIdleTimer();
    dtsWorkerIdleTimer = setTimeout(terminateDtsWorker, DTS_WORKER_IDLE_MS);
    dtsWorkerIdleTimer.unref();
};
const failPendingChecks = (error) => {
    terminateDtsWorker();
    const entries = [...pendingChecks.values()];
    pendingChecks.clear();
    for (const entry of entries) {
        entry.reject(error);
    }
};
/**
 * One worker per process, reused for every check: loading the TypeScript
 * compiler inside the worker costs seconds, so a fresh worker per check
 * would multiply that cost by the number of declaration files. Unref'd — it
 * never keeps the run alive — and transparently recreated if it dies.
 *
 * The entry is bootstrapped through an eval worker instead of being passed
 * as the worker URL directly: a worker thread has no loader hooks before its
 * entry loads, and the entry is a .ts file in source runs. The bootstrap
 * registers the synchronous loader hooks first (same relative position from
 * the src/ and dist/ layouts — three levels below the package root) and then
 * imports the real entry through them.
 */
const getDtsWorker = () => {
    if (dtsWorker) {
        // A job is arriving: cancel any pending teardown.
        clearDtsWorkerIdleTimer();
        return dtsWorker;
    }
    const loaderUrl = new URL('../../../dist/bin/lib/tsLoader.js', import.meta.url).href;
    const entryUrl = new URL('./typeCheckWorker.js', import.meta.url).href;
    /*
     * The bootstrap must not be fire-and-forget: an unhandled rejection in the
     * worker's main script kills the thread (exit code 1), and EVERY pending
     * check dies with it (`dts type-check worker exited with code 1`). A
     * transient loader/import failure under load — fd/IO contention, a flaky
     * import — is exactly that kind of hiccup, so:
     * await the registration, retry the whole sequence once after a short
     * pause, and only then exit non-zero (the parent's exit handler turns
     * that into a descriptive rejection of the pending set).
     */
    const bootstrap = [
        "const { registerHooks } = require('node:module')",
        `const loaderUrl = ${JSON.stringify(loaderUrl)}`,
        `const entryUrl = ${JSON.stringify(entryUrl)}`,
        'let registered = false',
        'const attempt = async () => {',
        '  if (!registered) {',
        '    const { resolve, load } = await import(loaderUrl)',
        '    registerHooks({ resolve, load })',
        '    registered = true',
        '  }',
        '  await import(entryUrl)',
        '}',
        'attempt().catch(async (error) => {',
        '  await new Promise((resolve) => setTimeout(resolve, 100))',
        '  try {',
        '    await attempt()',
        '  } catch (e2) {',
        "    console.error('[dts-worker] bootstrap failed:', e2)",
        '    // deterministic: exit now rather than lingering on loader handles',
        '    process.exit(1)',
        '  }',
        '})',
    ].join('\n');
    const worker = new Worker(bootstrap, { eval: true });
    // Never keeps the run alive on its own.
    worker.unref();
    getDtsWorkerRegistry().add(worker);
    worker.on('exit', () => {
        getDtsWorkerRegistry().delete(worker);
    });
    worker.on('message', (msg) => {
        const entry = pendingChecks.get(msg?.id);
        if (!entry) {
            return;
        }
        pendingChecks.delete(msg.id);
        if (msg.ok && isCheckResult(msg.result)) {
            entry.resolve(msg.result);
        }
        else if (msg.ok) {
            entry.reject(new Error('dts worker returned a malformed check result'));
        }
        else {
            // Rebuild a real Error (the clone loses the class): callers branch
            // on instance/error.message.
            const e = msg.error;
            const error = new Error(e?.message ?? 'dts type-check failed');
            if (e?.name) {
                error.name = e.name;
            }
            if (e?.stack) {
                error.stack = e.stack;
            }
            entry.reject(error);
        }
        scheduleDtsWorkerTeardown();
    });
    worker.on('error', (error) => failPendingChecks(error));
    worker.on('exit', (code) => {
        terminateDtsWorker();
        if (code !== 0) {
            failPendingChecks(new Error(`dts type-check worker exited with code ${code}`));
        }
    });
    dtsWorker = worker;
    return worker;
};
export const checkDtsFile = (file, root) => {
    const mtimeMs = mtimeOf(file);
    const tsconfigMtimeMs = mtimeOf(path.join(root, 'tsconfig.json'));
    const existing = cache.get(file);
    if (existing && existing.mtimeMs === mtimeMs && existing.tsconfigMtimeMs === tsconfigMtimeMs) {
        return existing.promise;
    }
    const promise = new Promise((resolve, reject) => {
        const id = nextCheckId++;
        pendingChecks.set(id, { resolve, reject });
        try {
            getDtsWorker().postMessage({ id, file, root });
        }
        catch (e) {
            pendingChecks.delete(id);
            reject(e);
        }
    });
    cache.set(file, { mtimeMs, tsconfigMtimeMs, promise });
    promise.catch(() => cache.delete(file));
    return promise;
};
/**
 * Cross-module-copy worker registry, on globalThis so the CLI's end-of-run
 * teardown reaches workers created by ANY copy of this module on the thread
 * (dogfood runs load both the dist and the src copy: test files resolve
 * '#lib/...' to src, the runner to dist). Without it a worker owned by the
 * OTHER copy would survive the teardown and keep its channel ref'd.
 */
const dtsWorkerRegistryKey = '__magicTestDtsWorkers';
const getDtsWorkerRegistry = () => {
    const g = globalThis;
    const existing = g[dtsWorkerRegistryKey];
    if (existing instanceof Set) {
        return existing;
    }
    const registry = new Set();
    g[dtsWorkerRegistryKey] = registry;
    return registry;
};
/**
 * Terminate every dts worker on this thread, regardless of which module copy
 * created it. Called by the CLI once the run is over: the channel of a live
 * worker keeps the event loop REF'D (worker.unref() does not unref the
 * implicit IPC port - see the note on DTS_WORKER_IDLE_MS), so without this
 * the process would sit idle until each worker's 5s quiet-period timer
 * fired - seconds of dead time after the final "Ran ..." line.
 */
export const teardownDtsWorkers = () => {
    for (const worker of getDtsWorkerRegistry()) {
        try {
            void worker.terminate().catch(() => undefined);
        }
        catch {
            // already dead
        }
    }
    getDtsWorkerRegistry().clear();
    terminateDtsWorker();
};
/** Drop cached results (used by tests). */
export const clearDtsCheckCache = () => {
    cache.clear();
    tsconfigCache = null;
};
//# sourceMappingURL=typeCheckDts.js.map
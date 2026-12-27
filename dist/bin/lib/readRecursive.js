var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx, extraExtensions, ignoreCase) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        if (extraExtensions) {
            for (var extension in extraExtensions) {
                var suffix = path.slice(-extension.length);
                if (suffix === extension || ignoreCase && suffix.toLowerCase() === extension.toLowerCase()) {
                    var output = extraExtensions[extension];
                    return output === extension ? path : path.slice(0, -extension.length) + output;
                }
            }
        }
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from '@magic/fs';
import is from '@magic/types';
import { armDomLazy } from '../../lib/dom/index.js';
import { toImportError } from '../../lib/importError.js';
import { resolveSvelteOnlyExports, writeTempFile, } from '../../lib/svelte/compile/resolveSvelteOnlyExports.js';
import { getCollectionConcurrency } from '../../lib/system/index.js';
import { limitedPromiseAllSettled } from './limitedPromiseAllSettled.js';
import { loadTestDefines, parseDefineValue } from './loadTestDefines.js';
import { loadWalkCache, getWalkDir, recordWalkDir, saveWalkCache, } from './walkCache.js';
/**
 * Type guard for ImportResult.
 */
const isImportResult = (obj) => {
    return (is.objectNative(obj) &&
        'type' in obj &&
        (obj.type === 'file' || obj.type === 'directory' || obj.type === 'error' || obj.type === 'skip'));
};
/**
 * Type guard for WalkEntry (the cached/persisted shape is `unknown` on the
 * way in, so the real entry type needs a runtime guard).
 */
const isWalkEntry = (v) => is.objectNative(v) &&
    is.string(v.name) &&
    is.string(v.realPath) &&
    (v.type === 'file' || v.type === 'dir' || v.type === 'other');
/**
 * Test-file import concurrency for the collection walk.
 *
 * Derived from the container-aware CPU count (see lib/system) instead of the
 * old hardcoded 50: 50 concurrent dynamic imports on a 1-CPU container meant
 * every item waited behind ~49 siblings for its turn, which is exactly what
 * blew the per-file discovery budget and silently dropped test files.
 */
export const getConcurrencyLimit = () => getCollectionConcurrency();
/**
 * Resolve a directory's walk entries (name/type/realpath) — from the walk
 * cache when fresh, otherwise with a live concurrent realpath+stat that
 * records the result for the next run. The cached path replaces
 * readdir + realpath + stat per entry with a single stat per directory.
 */
const resolveWalkEntries = async (walkCache, targetDir, relDir) => {
    const cached = await getWalkDir(walkCache, targetDir, relDir);
    if (cached) {
        return cached.entries;
    }
    const files = (await fs.readdir(targetDir)).filter(f => !f.startsWith('.'));
    const resolved = await limitedPromiseAllSettled(files, getConcurrencyLimit(), async (file) => {
        const filePath = path.join(targetDir, file);
        let realPath;
        try {
            realPath = await fs.realpath(filePath);
        }
        catch {
            return null;
        }
        let type;
        try {
            const stat = await fs.stat(filePath);
            type = stat.isDirectory() ? 'dir' : stat.isFile() ? 'file' : 'other';
        }
        catch {
            return null;
        }
        return { name: file, type, realPath };
    }, { label: file => file });
    const entries = [];
    for (const r of resolved) {
        if (r.status === 'fulfilled' && isWalkEntry(r.value)) {
            entries.push(r.value);
        }
    }
    try {
        recordWalkDir(walkCache, relDir, (await fs.stat(targetDir)).mtimeMs, entries);
    }
    catch {
        // best effort: a recording failure just means a cache miss next run
    }
    return entries;
};
/** The walk cache used by the current collection run (set by the entry points). */
let activeWalkCache = null;
const importFile = async (filePath) => {
    try {
        const isUrl = filePath.startsWith('file://');
        const fsPath = isUrl ? fileURLToPath(filePath) : filePath;
        const code = await fs.readFile(fsPath, 'utf-8');
        const transformedCode = await resolveSvelteOnlyExports(code, path.dirname(fsPath));
        let importPath;
        if (transformedCode !== code) {
            const tempFile = await writeTempFile(filePath, transformedCode);
            importPath = pathToFileURL(tempFile).href;
        }
        else {
            importPath = isUrl ? filePath : pathToFileURL(fsPath).href;
        }
        // Ensure DOM globals exist in this process before importing the test
        // file: files that only type-import @magic/test never trigger the index
        // module's arm call, and DOM-dependent source modules (e.g. svelte)
        // would otherwise fail with "window is not defined". armDomLazy is
        // idempotent — by default it builds the happy-dom window eagerly here,
        // before any collected file runs (.plans/COMPONENTS.md, P3);
        // MAGIC_TEST_LAZY_DOM=1 defers the build to first DOM access.
        armDomLazy();
        const mod = await import(__rewriteRelativeImportExtension(importPath));
        // catch es6 export default
        if (is.module(mod)) {
            const m = { ...mod };
            if (is.ownProp(m, 'default')) {
                return m.default;
            }
            else {
                // No default export: this is a side-effect helper (DOM shims, shared
                // fixtures, locks) rather than a test suite. Return undefined so the
                // collector skips it instead of failing the run with E_EMPTY_SUITE.
                return undefined;
            }
        }
        else {
            return mod;
        }
    }
    catch (err) {
        if (process.env.MAGIC_TEST_VERBOSE_ERRORS) {
            console.error('Import error details for', filePath, err);
        }
        throw toImportError(filePath, err);
    }
};
const visitedDirs = new Set();
/**
 * Reset visitedDirs between test runs to prevent stale symlink cycle detection
 */
export const resetVisitedDirs = () => {
    visitedDirs.clear();
};
/**
 * Load errors collected during the CURRENT collection run.
 *
 * The collector reports per directory as it walks, but a dropped test file must
 * never be invisible: unit.ts reads this list and fails the run when anything
 * failed to load (opt out with MAGIC_TEST_ALLOW_PARTIAL=1). Reset by every
 * public entry point so a second collection in the same process cannot inherit
 * the first one's errors.
 */
let collectionErrors = [];
export const resetCollectionErrors = () => {
    collectionErrors = [];
};
export const getCollectionErrors = () => [...collectionErrors];
/**
 * Inject vite/test defines into globalThis for a file before import
 */
const applyTestDefines = async (filePath, testDefines) => {
    const { getViteDefine } = await import('../../lib/svelte/viteConfig/index.js');
    const defines = {
        ...(await getViteDefine(filePath)),
        ...testDefines,
    };
    const g = globalThis;
    for (const [key, value] of Object.entries(defines)) {
        g[key] = is.string(value) ? parseDefineValue(value) : value;
    }
};
/**
 * Log test-file load errors without throwing - the run continues with the
 * tests that loaded successfully.
 *
 * Errors are accumulated for the caller (unit.ts) rather than printed here:
 * printing per directory duplicated the final summary, and only the caller
 * knows whether the run is allowed to continue (MAGIC_TEST_ALLOW_PARTIAL).
 */
const reportLoadErrors = (errors) => {
    if (errors.length === 0) {
        return;
    }
    collectionErrors.push(...errors);
    if (process.env.MAGIC_TEST_VERBOSE_ERRORS) {
        for (const e of errors) {
            console.error('--- error details for', e.file, '---');
            console.error(e.error);
        }
    }
};
const readRecursiveImpl = async (dir = '', onProgress) => {
    const testDir = path.join(process.cwd(), 'test');
    const targetDir = path.join(testDir, dir);
    let tests = {};
    const errors = [];
    // first resolve test/{dir/?}index.js or index.ts
    // if they exist, we will simply import it as is and do no recursion.
    let indexFilePath = path.join(targetDir, 'index.js');
    const indexFileTsPath = path.join(targetDir, 'index.ts');
    if (await fs.exists(indexFileTsPath)) {
        indexFilePath = indexFileTsPath;
    }
    const testDefines = await loadTestDefines(process.cwd());
    let processedCount = 0;
    if (await fs.exists(indexFilePath)) {
        // if index.js exists, we will simply import it as is and do no recursion.
        const fileP = indexFilePath.replace(testDir, '');
        const importPath = pathToFileURL(indexFilePath).href;
        try {
            await applyTestDefines(indexFilePath, testDefines);
            const imported = await importFile(importPath);
            // Dynamic-import boundary: a test module's default export is only known
            // to be a collection by convention; the runner validates it downstream.
            tests[fileP] = imported;
            processedCount = 1;
            // Report progress
            if (onProgress) {
                onProgress(1);
            }
        }
        catch (err) {
            const error = is.error(err) ? err : new Error(String(err));
            errors.push({ file: fileP, error });
        }
    }
    else {
        // if dir/index.js does not exist, require all files and subdirectories of files
        const entries = await resolveWalkEntries(activeWalkCache ?? { dirs: {} }, targetDir, dir);
        // Use allSettled with concurrency limit to prevent file descriptor exhaustion
        const results = await limitedPromiseAllSettled(entries, getConcurrencyLimit(), async (entry) => {
            const file = entry.name;
            const filePath = path.join(targetDir, file);
            // Check if we've already visited this real path (circular symlink protection)
            if (visitedDirs.has(entry.realPath)) {
                return { type: 'skip', file };
            }
            if (entry.type === 'dir') {
                visitedDirs.add(entry.realPath);
                try {
                    // Recursively get tests and file count from child directory
                    const deepResult = await readRecursiveImpl(dir ? path.join(dir, file) : file);
                    processedCount += deepResult.fileCount;
                    if (onProgress) {
                        onProgress(processedCount);
                    }
                    return { type: 'directory', file, tests: deepResult.tests };
                }
                catch (err) {
                    const relPath = path.join(dir || '', file);
                    const error = is.error(err) ? err : new Error(String(err));
                    return { type: 'error', file: relPath, error };
                }
            }
            else if (entry.type === 'file') {
                if (!file.endsWith('js') && !file.endsWith('mjs') && !file.endsWith('ts')) {
                    return { type: 'skip', file };
                }
                if (file.endsWith('.d.ts')) {
                    return { type: 'skip', file };
                }
                const fileP = filePath.replace(testDir, '');
                try {
                    await applyTestDefines(filePath, testDefines);
                    const test = await importFile(filePath);
                    processedCount++;
                    if (onProgress) {
                        onProgress(processedCount);
                    }
                    // Dynamic-import boundary: a test module's default export is a
                    // TestCollection by convention only; the runner validates the
                    // shape downstream (E_EMPTY_SUITE etc).
                    return { type: 'file', file: fileP, test: test };
                }
                catch (err) {
                    const error = is.error(err) ? err : new Error(String(err));
                    return { type: 'error', file: fileP, error };
                }
            }
            return { type: 'skip', file };
        }, 
        // Label every item so a timeout/stall names the file instead of printing
        // `[object Object]` (the walk entry) under the pseudo-path `unknown`.
        { label: entry => path.join(dir || '', entry.name) });
        // Process results
        for (const result of results) {
            if (!result) {
                continue;
            }
            if (result.status === 'fulfilled') {
                // Defensive: `value` is typed ImportResult, but a settled-without-
                // value hole must not slip through as a valid result.
                const value = result.value;
                if (!isImportResult(value)) {
                    // Unexpected result type, treat as skip
                    continue;
                }
                if (value.type === 'file' && value.test !== undefined && value.file) {
                    tests[value.file] = value.test;
                }
                else if (value.type === 'directory' && value.tests !== undefined) {
                    tests = {
                        ...tests,
                        ...value.tests,
                    };
                }
                else if (value.type === 'error') {
                    // value.error is defined for error type
                    const err = value.error || new Error('Unknown import error');
                    errors.push({ file: value.file || 'unknown', error: err });
                }
                // skip type is ignored
            }
            else {
                // This shouldn't happen as we catch all rejections, but just in case
                errors.push({ file: 'unknown', error: new Error(String(result.reason)) });
            }
        }
    }
    reportLoadErrors(errors);
    return { tests, fileCount: processedCount };
};
/**
 * Import a single explicitly selected test file (via --filter) using the same
 * keying/defines logic as the directory walk
 */
export const readSingleTestFile = async (absFilePath, onProgress) => {
    const testDir = path.join(process.cwd(), 'test');
    const fileP = absFilePath.replace(testDir, '');
    const tests = {};
    const errors = [];
    let processedCount = 0;
    const testDefines = await loadTestDefines(process.cwd());
    try {
        await applyTestDefines(absFilePath, testDefines);
        const test = await importFile(absFilePath);
        if (test !== undefined) {
            tests[fileP] = test;
            processedCount = 1;
        }
    }
    catch (err) {
        const error = is.error(err) ? err : new Error(String(err));
        errors.push({ file: fileP, error });
    }
    if (onProgress) {
        onProgress(processedCount);
    }
    reportLoadErrors(errors);
    return { tests, fileCount: processedCount };
};
export const collectRecursive = async (dir = '', onProgress) => {
    resetCollectionErrors();
    const walkCache = await loadWalkCache();
    activeWalkCache = walkCache;
    try {
        const result = await readRecursiveImpl(dir, onProgress);
        return { ...result, errors: getCollectionErrors() };
    }
    finally {
        saveWalkCache(walkCache);
        activeWalkCache = null;
    }
};
export const readRecursive = async (dir = '', onProgress) => {
    const result = await collectRecursive(dir, onProgress);
    return result.tests;
};
/**
 * Collect tests from explicit --filter paths (files and/or dirs under
 * test/). Directory roots recurse like a normal walk (including the
 * index.js/ts shortcut); file roots import that single file.
 */
export const readTestPaths = async (filePaths, onProgress) => {
    resetCollectionErrors();
    const walkCache = await loadWalkCache();
    activeWalkCache = walkCache;
    try {
        const result = await readTestPathsImpl(filePaths, onProgress);
        return { ...result, errors: getCollectionErrors() };
    }
    finally {
        saveWalkCache(walkCache);
        activeWalkCache = null;
    }
};
const readTestPathsImpl = async (filePaths, onProgress) => {
    const testDir = path.join(process.cwd(), 'test');
    let tests = {};
    let fileCount = 0;
    for (const p of filePaths) {
        const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(process.cwd(), p);
        let stat;
        try {
            stat = await fs.stat(abs);
        }
        catch {
            continue;
        }
        const result = stat.isDirectory()
            ? await readRecursiveImpl(path.relative(testDir, abs), onProgress)
            : await readSingleTestFile(abs, onProgress);
        tests = { ...tests, ...result.tests };
        fileCount += result.fileCount;
    }
    return { tests, fileCount };
};
//# sourceMappingURL=readRecursive.js.map
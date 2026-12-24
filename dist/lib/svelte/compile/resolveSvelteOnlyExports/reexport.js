/**
 * JS re-export rewriting for svelte-only barrels — extracted from
 * src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * handleJsWithSvelteReexports walks a .js/.mjs file's export/import graph and
 * rewrites every specifier that lands in a .svelte file (or a svelte-only
 * package) to the compiled temp-file URL, recursively processing .js
 * re-export chains. The compile entry (compileSvelteOnlyExport) lives in the
 * parent module and is imported back here — a runtime-only circular import
 * (ESM live bindings resolve it at call time).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { getCwd, CACHE_DIR } from '../../../../constants.js';
import { existsCached } from '../../../caches/pathCache.js';
import { getSvelteCompiler } from '../../compiler-cache.js';
import { hasSvelteRunes, parseFile, extractExports, extractImports } from '../astParse.js';
import { compileSvelteOnlyExport } from '../resolveSvelteOnlyExports.js';
import { processImports } from '../processImports.js';
import { resolvePackageExport } from '../resolvePackageExport.js';
import { computeTempPath, writeTempFile } from '../tempFiles.js';
import { transformForNode } from '../transformForNode.js';
import { degradedStore, resolveAppImport, resolveRelativeToUrl, withCompileTimeout, SVELTE_EXPORT_COMPILE_TIMEOUT_MS, } from './state.js';
/**
 * Classify a failed svelte-only barrel compile (OPEN_ISSUES §7 P1.1).
 *
 * The old placeholder (`export const X = {}`) turned the real cause into a
 * baffling "X is not a function" at test time, far from the failure — and a
 * NON-timeout compile error was stubbed with no warning at all. `cause` is
 * the message the throwing placeholder carries; `isTimeout` decides whether
 * the transform must be marked degraded (uncached — a retry next run may
 * succeed under less load; a content-addressed cache key would otherwise
 * serve the stub forever for an unchanged source).
 */
export const degradedCompileInfo = (sourcePath, e) => {
    const err = is.instance(e, Error) ? e : new Error(String(e));
    const isTimeout = err.message.startsWith('compile timeout');
    const detail = isTimeout
        ? `did not compile within ${SVELTE_EXPORT_COMPILE_TIMEOUT_MS / 1000}s (machine load?)`
        : `failed to compile: ${err.message}`;
    return {
        isTimeout,
        cause: `svelte-only barrel: ${path.basename(sourcePath)} ${detail}. This export is a placeholder — this error is the real cause of the failure.`,
    };
};
/**
 * Placeholder export for a degraded compile: callable, and throws the cause
 * WHEN USED, so the failure points at the compile that failed instead of a
 * generic TypeError. Property access behaves like the old `{}` (undefined).
 */
export const degradedExportStub = (name, cause) => `export const ${name} = function ${name}() { throw new Error(${JSON.stringify(cause)}) }`;
// Process a `.js` file reachable via re-exports. When it was already processed in this
// traversal (shared `visited` set, e.g. the same file re-exported both via
// `export * from './x.js'` and `export * as X from './x.js'`), reuse the already-written
// mirror URL instead of re-writing the raw content over the processed copy.
export const processJsReexport = async (absolutePath, exportNames, visited) => {
    let tempFile;
    if (visited.has(absolutePath)) {
        tempFile = computeTempPath(absolutePath);
    }
    else {
        const reexportContent = await fs.readFile(absolutePath, 'utf-8');
        const processedReexport = await handleJsWithSvelteReexports(reexportContent, absolutePath, path.dirname(absolutePath), visited, exportNames);
        tempFile = await writeTempFile(absolutePath, processedReexport);
    }
    return pathToFileURL(tempFile).href;
};
export const handleJsWithSvelteReexports = async (code, jsFilePath, _sourceDir, visited, exportNames) => {
    visited ??= new Set();
    if (visited.has(jsFilePath)) {
        return code;
    }
    visited.add(jsFilePath);
    const replacements = [];
    const fileInfo = await parseFile(code, jsFilePath);
    const exports = extractExports(fileInfo);
    const imports = extractImports(fileInfo);
    let jsDir = path.dirname(jsFilePath);
    if (jsFilePath.includes('node_modules_processed')) {
        // Handle paths like .magic-test-cache/node_modules_processed/package/path
        // by stripping the cache prefix and reconstructing the original node_modules path
        const cachePrefix = path.join(getCwd(), CACHE_DIR, 'node_modules_processed');
        const relFromProcessed = jsFilePath
            .replace(cachePrefix + path.sep, '')
            .replace('node_modules_processed/', '');
        jsDir = path.dirname(path.join(getCwd(), 'node_modules', relFromProcessed));
    }
    const exportsByOriginalText = new Map();
    for (const exp of exports) {
        const key = exp.originalText || '';
        const group = exportsByOriginalText.get(key) || [];
        group.push(exp);
        exportsByOriginalText.set(key, group);
    }
    for (const exps of exportsByOriginalText.values()) {
        if (exps.length === 0) {
            continue;
        }
        const firstExp = exps[0];
        if (firstExp.isBatch && firstExp.source?.endsWith('.svelte')) {
            const absoluteSveltePath = path.resolve(jsDir, firstExp.source);
            try {
                const result = (await withCompileTimeout(compileSvelteOnlyExport(absoluteSveltePath, jsDir, exportNames), path.basename(absoluteSveltePath)));
                const compiledUrl = pathToFileURL(result).href;
                const svelteDefaultName = path.basename(absoluteSveltePath, '.svelte');
                replacements.push({
                    original: firstExp.originalText || `export * from '${firstExp.source}'`,
                    replacement: `export { ${svelteDefaultName} } from '${compiledUrl}'`,
                });
            }
            catch (e) {
                const { isTimeout, cause } = degradedCompileInfo(absoluteSveltePath, e);
                if (isTimeout) {
                    const degraded = degradedStore.getStore();
                    if (degraded) {
                        degraded.hit = true;
                    }
                    log.warn(`${cause} Emitting a throwing placeholder. The result is not cached; the next run retries.`);
                }
                else {
                    log.warn(`${cause} Emitting a throwing placeholder.`);
                }
                const svelteDefaultName = path.basename(absoluteSveltePath, '.svelte');
                replacements.push({
                    original: firstExp.originalText || `export * from '${firstExp.source}'`,
                    replacement: degradedExportStub(svelteDefaultName, cause),
                });
            }
        }
        else if (firstExp.isBatch && firstExp.source?.endsWith('.js')) {
            const absolutePath = path.resolve(jsDir, firstExp.source);
            if (await existsCached(absolutePath)) {
                const tempUrl = await processJsReexport(absolutePath, exportNames, visited);
                replacements.push({
                    original: firstExp.originalText || `export * from '${firstExp.source}'`,
                    replacement: `export * from '${tempUrl}'`,
                });
            }
        }
        else if (firstExp.source?.endsWith('.svelte')) {
            const absoluteSveltePath = path.resolve(jsDir, firstExp.source);
            try {
                const result = (await withCompileTimeout(compileSvelteOnlyExport(absoluteSveltePath, jsDir, exportNames), path.basename(absoluteSveltePath)));
                const compiledUrl = pathToFileURL(result).href;
                const specifiers = exps.map(exp => {
                    const exportName = exp.alias || exp.name;
                    const isDefault = exp.name === 'default';
                    return isDefault ? `default as ${exportName}` : exportName;
                });
                const hasNamespaceReexport = exps.some(exp => exp.name === '*' && exp.alias);
                if (hasNamespaceReexport) {
                    const namespaceExport = exps.find(exp => exp.name === '*' && exp.alias);
                    replacements.push({
                        original: firstExp.originalText ||
                            `export * as ${namespaceExport.alias} from '${firstExp.source}'`,
                        replacement: `export * as ${namespaceExport.alias} from '${compiledUrl}'`,
                    });
                }
                else {
                    replacements.push({
                        original: firstExp.originalText ||
                            `export { ${exps.map(e => e.name).join(', ')} } from '${firstExp.source}'`,
                        replacement: `export { ${specifiers.join(', ')} } from '${compiledUrl}'`,
                    });
                }
            }
            catch (e) {
                const { isTimeout, cause } = degradedCompileInfo(absoluteSveltePath, e);
                if (isTimeout) {
                    const degraded = degradedStore.getStore();
                    if (degraded) {
                        degraded.hit = true;
                    }
                    log.warn(`${cause} Emitting throwing placeholders. The result is not cached; the next run retries.`);
                }
                else {
                    log.warn(`${cause} Emitting throwing placeholders.`);
                }
                exps.forEach(exp => {
                    const exportName = exp.alias || exp.name;
                    replacements.push({
                        original: firstExp.originalText ||
                            `export { ${exps.map(e => e.name).join(', ')} } from '${firstExp.source}'`,
                        replacement: degradedExportStub(exportName, cause),
                    });
                });
            }
        }
        else if (firstExp.source?.endsWith('.js')) {
            const absolutePath = path.resolve(jsDir, firstExp.source);
            if (await existsCached(absolutePath)) {
                const reexportContent = await fs.readFile(absolutePath, 'utf-8');
                let tempUrl;
                if (hasSvelteRunes(reexportContent)) {
                    try {
                        const { compileModule } = await getSvelteCompiler();
                        const result = compileModule(reexportContent, { filename: absolutePath });
                        const jsCodeString = String(result.js.code);
                        const code = await processImports(jsCodeString, absolutePath);
                        const transformedCode = transformForNode(code, absolutePath);
                        tempUrl = pathToFileURL(await writeTempFile(absolutePath, transformedCode)).href;
                    }
                    catch {
                        // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                        // Skip processing and use original content
                        tempUrl = pathToFileURL(await writeTempFile(absolutePath, reexportContent)).href;
                    }
                }
                else {
                    tempUrl = await processJsReexport(absolutePath, exportNames, visited);
                }
                const specifiers = exps.map(exp => {
                    const exportName = exp.alias || exp.name;
                    const isDefault = exp.name === 'default';
                    return isDefault ? `default as ${exportName}` : exportName;
                });
                const hasNamespaceReexport = exps.some(exp => exp.name === '*' && exp.alias);
                if (hasNamespaceReexport) {
                    const namespaceExport = exps.find(exp => exp.name === '*' && exp.alias);
                    replacements.push({
                        original: firstExp.originalText ||
                            `export * as ${namespaceExport.alias} from '${firstExp.source}'`,
                        replacement: `export * as ${namespaceExport.alias} from '${tempUrl}'`,
                    });
                }
                else {
                    replacements.push({
                        original: firstExp.originalText ||
                            `export { ${exps.map(e => e.name).join(', ')} } from '${firstExp.source}'`,
                        replacement: `export { ${specifiers.join(', ')} } from '${tempUrl}'`,
                    });
                }
            }
        }
        else if (firstExp.source?.startsWith('.')) {
            const absoluteUrl = await resolveRelativeToUrl(firstExp.source, jsDir);
            if (absoluteUrl) {
                const specifiers = exps.map(exp => {
                    const exportName = exp.alias || exp.name;
                    const isDefault = exp.name === 'default';
                    return isDefault ? 'default as ' + exportName : exportName;
                });
                replacements.push({
                    original: firstExp.originalText ||
                        'export { ' + exps.map(e => e.name).join(', ') + " } from '" + firstExp.source + "'",
                    replacement: 'export { ' + specifiers.join(', ') + " } from '" + absoluteUrl + "'",
                });
            }
        }
        else if (firstExp.source?.startsWith('@') ||
            (!firstExp.source?.startsWith('.') &&
                !firstExp.source?.startsWith('$') &&
                !firstExp.source?.startsWith('/'))) {
            const source = firstExp.source;
            const resolved = await resolvePackageExport(source, jsDir);
            if (resolved.isSvelteOnly && resolved.resolvedPath) {
                const compiledPath = await compileSvelteOnlyExport(resolved.resolvedPath, jsDir, exportNames);
                const compiledUrl = pathToFileURL(compiledPath).href;
                replacements.push({
                    original: firstExp.originalText || `export * from '${source}'`,
                    replacement: `export * from '${compiledUrl}'`,
                });
            }
        }
    }
    for (const imp of imports) {
        if (imp.type === 'static' || imp.type === 'namespace') {
            const importPath = imp.source;
            if (importPath.startsWith('.')) {
                const absolutePath = path.resolve(jsDir, importPath);
                const absoluteUrl = await resolveRelativeToUrl(importPath, jsDir);
                if (absoluteUrl && (absolutePath.endsWith('.js') || absolutePath.endsWith('.mjs'))) {
                    const depContent = await fs.readFile(absolutePath, 'utf-8');
                    let contentToWrite = depContent;
                    if (hasSvelteRunes(depContent)) {
                        try {
                            const { compileModule } = await getSvelteCompiler();
                            const result = compileModule(depContent, { filename: absolutePath });
                            const jsCodeString = String(result.js.code);
                            const code = await processImports(jsCodeString, absolutePath);
                            contentToWrite = transformForNode(code, absolutePath);
                        }
                        catch {
                            // Pre-compiled Svelte files may contain `import * as $` which Svelte 5 rejects
                            // Skip processing and use original content
                        }
                    }
                    const tempFile = await writeTempFile(absolutePath, contentToWrite);
                    const tempUrl = pathToFileURL(tempFile).href;
                    replacements.push({
                        original: imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${importPath}'`,
                        replacement: `import { ${imp.specifiers.join(', ')} } from '${tempUrl}'`,
                    });
                }
                else if (absoluteUrl) {
                    replacements.push({
                        original: imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${importPath}'`,
                        replacement: `import { ${imp.specifiers.join(', ')} } from '${absoluteUrl}'`,
                    });
                }
            }
            else if (importPath?.startsWith('$app')) {
                const shimResolved = await resolveAppImport(importPath);
                if (shimResolved) {
                    const shimUrl = pathToFileURL(shimResolved).href;
                    replacements.push({
                        original: imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${importPath}'`,
                        replacement: `import { ${imp.specifiers.join(', ')} } from '${shimUrl}'`,
                    });
                }
            }
            else if (importPath?.startsWith('@') ||
                (!importPath?.startsWith('.') &&
                    !importPath?.startsWith('$') &&
                    !importPath?.startsWith('/'))) {
                const source = importPath;
                const resolved = await resolvePackageExport(source, jsDir);
                try {
                    if (resolved.isSvelteOnly && resolved.resolvedPath) {
                        const compiledPath = await compileSvelteOnlyExport(resolved.resolvedPath, jsDir, exportNames);
                        const compiledUrl = pathToFileURL(compiledPath).href;
                        replacements.push({
                            original: imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${source}'`,
                            replacement: `import { ${imp.specifiers.join(', ')} } from '${compiledUrl}'`,
                        });
                    }
                }
                catch {
                    // Skip import that can't be compiled
                }
            }
        }
    }
    let result = code;
    for (const { original, replacement } of replacements) {
        result = result.replace(original, replacement);
    }
    // Replace any remaining unresolved .svelte imports with stub exports
    const svelteImportRegex = /export\s+(?:{[^}]*}|[*])\s+from\s+['"]\.+\.+\/[^'"]*\.svelte['"]/g;
    let match;
    while ((match = svelteImportRegex.exec(result)) !== null) {
        const importDecl = match[0];
        const defaultMatch = importDecl.match(/export\s+{\s+default\s+as\s+(\w+)\s+}/);
        const batchMatch = importDecl.match(/export\s+\*\s+from/);
        if (batchMatch) {
            result = result.replace(importDecl, `// stub: ${importDecl}`);
        }
        else if (defaultMatch) {
            result = result.replace(importDecl, `export const ${defaultMatch[1]} = {}`);
        }
        else {
            result = result.replace(importDecl, `// stub: ${importDecl}`);
        }
    }
    return result;
};
//# sourceMappingURL=reexport.js.map
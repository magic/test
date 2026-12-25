/**
 * Test-file transform: resolve svelte-only package imports/exports in test
 * source code to compiled temp-file URLs — extracted from
 * src/lib/svelte/compile/resolveSvelteOnlyExports.ts.
 *
 * The transform is pure in (code, sourceDir); the cached wrapper persists
 * results in the resolve-transform disk cache, skipping degraded results
 * (per-export compile timeouts) so the next run retries.
 */
import { pathToFileURL } from 'node:url';
import { getResolveTransform, recordResolveTransform, } from '../../../caches/resolveTransformCache.js';
import { parseFile, extractImports, extractExports } from '../astParse.js';
import { extractNamedExportsRecursive, findSvelteFileForExport, extractNamedImportsFromCode, } from '../exportAnalysis.js';
import { isSkipPattern } from '../pathUtils.js';
import { resolvePackageExport } from '../resolvePackageExport.js';
import { compileSvelteOnlyExport } from '../resolveSvelteOnlyExports.js';
import { writeTempFile } from '../tempFiles.js';
import { degradedStore, resolveAppImport } from './state.js';
const resolveSvelteOnlyExportsImpl = async (code, sourceDir) => {
    let result = code;
    const fileInfo = await parseFile(code, '<inline>');
    const imports = extractImports(fileInfo);
    const exports = extractExports(fileInfo);
    // Handle $app/* imports first (before early return check)
    for (const imp of imports) {
        if ((imp.type === 'static' || imp.type === 'namespace') && imp.source?.startsWith('$app')) {
            const shimResolved = await resolveAppImport(imp.source);
            if (shimResolved) {
                const shimUrl = pathToFileURL(shimResolved).href;
                result = result.replace(imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${imp.source}'`, `import { ${imp.specifiers.join(', ')} } from '${shimUrl}'`);
            }
        }
    }
    const specsToResolve = new Set();
    for (const imp of imports) {
        if (imp.source && !isSkipPattern(imp.source)) {
            specsToResolve.add(imp.source);
        }
    }
    for (const exp of exports) {
        if (exp.source && !isSkipPattern(exp.source)) {
            specsToResolve.add(exp.source);
        }
    }
    if (specsToResolve.size === 0) {
        return result;
    }
    const resolutions = await Promise.all([...specsToResolve].map(async (spec) => {
        const resolved = await resolvePackageExport(spec, sourceDir);
        let compiledPath = null;
        let exportStarCode = null;
        if (resolved.isSvelteOnly && resolved.resolvedPath) {
            try {
                const namedImports = extractNamedImportsFromCode(code, spec);
                if (namedImports.length > 0) {
                    const svelteFiles = await Promise.all(namedImports.map(async (name) => {
                        const sveltePath = await findSvelteFileForExport(resolved.resolvedPath, name);
                        return sveltePath ? { name, sveltePath } : null;
                    }));
                    const validSvelteFiles = svelteFiles.filter((f) => f !== null);
                    if (validSvelteFiles.length > 0) {
                        const compiledSvelteFiles = await Promise.all(validSvelteFiles.map(async ({ name, sveltePath }) => {
                            const compiled = await compileSvelteOnlyExport(sveltePath, sourceDir);
                            return { name, compiledPath: compiled };
                        }));
                        const barrelContent = compiledSvelteFiles
                            .map(({ name, compiledPath: cp }) => {
                            const url = pathToFileURL(cp).href;
                            return `export { default as ${name} } from '${url}'`;
                        })
                            .join('\n');
                        const barrelPath = resolved.resolvedPath.replace(/\.js$/, '.svelte-only-barrel.js');
                        const barrelTmpFile = await writeTempFile(barrelPath, barrelContent);
                        compiledPath = barrelTmpFile;
                        exportStarCode = `export { ${compiledSvelteFiles.map(f => f.name).join(', ')} } from '${pathToFileURL(barrelTmpFile).href}'`;
                    }
                }
                else {
                    compiledPath = await compileSvelteOnlyExport(resolved.resolvedPath, sourceDir);
                    const exportInfos = await extractNamedExportsRecursive(resolved.resolvedPath);
                    if (exportInfos.length > 0) {
                        const names = exportInfos.map(e => e.alias || e.name);
                        exportStarCode = `export { ${names.join(', ')} } from '${pathToFileURL(compiledPath).href}'`;
                    }
                    else {
                        exportStarCode = `export * from '${pathToFileURL(compiledPath).href}'`;
                    }
                }
            }
            catch {
                // Skip package that can't be compiled
            }
        }
        return { spec, resolved, compiledPath, exportStarCode };
    }));
    const specToReplacement = new Map();
    for (const r of resolutions) {
        specToReplacement.set(r.spec, r);
    }
    const exportStarReplacements = [];
    let exportStarCounter = 0;
    for (const imp of imports) {
        if (imp.type === 'dynamic' && imp.source) {
            const replacement = specToReplacement.get(imp.source);
            if (replacement?.resolved.isSvelteOnly && replacement.compiledPath) {
                result = result.replace(imp.originalText || `import('${imp.source}')`, `import('${pathToFileURL(replacement.compiledPath).href}')`);
            }
        }
    }
    for (const exp of exports) {
        if (exp.source && exp.isBatch && !exp.source.endsWith('.svelte')) {
            const replacement = specToReplacement.get(exp.source);
            if (replacement?.exportStarCode) {
                const placeholder = `__EXPORT_STAR_${exportStarCounter++}__`;
                exportStarReplacements.push({ placeholder, code: replacement.exportStarCode });
                result = result.replace(exp.originalText || `export * from '${exp.source}'`, placeholder);
            }
        }
    }
    for (const imp of imports) {
        if (imp.type === 'sideEffect' && imp.source) {
            const replacement = specToReplacement.get(imp.source);
            if (replacement?.resolved.isSvelteOnly && replacement.resolved.resolvedPath) {
                result = result.replace(imp.originalText || `import '${imp.source}'`, '');
            }
        }
    }
    for (const imp of imports) {
        if ((imp.type === 'static' || imp.type === 'namespace') && imp.source) {
            const replacement = specToReplacement.get(imp.source);
            if (replacement?.resolved.isSvelteOnly && replacement.compiledPath) {
                result = result.replace(imp.originalText || `import { ${imp.specifiers.join(', ')} } from '${imp.source}'`, `import { ${imp.specifiers.join(', ')} } from '${pathToFileURL(replacement.compiledPath).href}'`);
            }
        }
    }
    for (const exp of exports) {
        if (exp.source && !exp.isBatch) {
            const replacement = specToReplacement.get(exp.source);
            if (replacement?.resolved.isSvelteOnly && replacement.compiledPath) {
                result = result.replace(exp.originalText ||
                    `export { ${exp.name} as ${exp.alias || exp.name} } from '${exp.source}'`, `export { ${exp.alias || exp.name} } from '${pathToFileURL(replacement.compiledPath).href}'`);
            }
        }
    }
    for (const { placeholder, code } of exportStarReplacements) {
        result = result.replace(placeholder, code);
    }
    return result;
};
/**
 * Cached wrapper around resolveSvelteOnlyExportsImpl.
 *
 * The transformation is pure in (code, sourceDir), so results are cached on
 * disk keyed by their combined hash. Most test files contain no svelte
 * imports and come out unchanged; the cache lets warm runs skip the full
 * AST parse + package resolution entirely.
 */
export const resolveSvelteOnlyExports = async (code, sourceDir) => {
    const cached = await getResolveTransform(code, sourceDir);
    if (cached !== null) {
        return cached;
    }
    const degraded = { hit: false };
    const result = await degradedStore.run(degraded, async () => resolveSvelteOnlyExportsImpl(code, sourceDir));
    // A degraded transform (a per-export compile timed out under load) must
    // not be persisted: the {} placeholder would hide the export in every
    // subsequent run until the cache is cleared. Skipping the record makes
    // the next run retry the compile.
    if (!degraded.hit) {
        // Fire-and-forget: populate the disk cache for the next run without
        // slowing down this one.
        recordResolveTransform(code, sourceDir, result);
    }
    return result;
};
//# sourceMappingURL=transform.js.map
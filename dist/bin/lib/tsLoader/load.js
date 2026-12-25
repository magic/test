/**
 * The synchronous load hook — extracted from src/bin/lib/tsLoader.ts.
 *
 * Per-extension load strategies:
 *   - http(s) URLs → bridge fetches source
 *   - self-hosting hack (/magic/util/test/src/) → .js→.ts swap
 *   - .svelte.ts → resolveDollarLibImports + stripTypes + svelte compileModule
 *   - .svelte.js → serve verbatim from cache; otherwise same pipeline
 *   - .ts → resolveDollarLibImports + stripTypes
 *   - .mjs → TypeScript detection + stripTypes
 *   - .css → empty module
 */
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CACHE_DIR, getCwd } from '../../../constants.js';
import { extractImportsSync } from '../../../lib/svelte/compile/astParse.js';
import { callBridge } from '../sync/bridge.js';
import { resolveAliasSync } from '../sync/syncAliases.js';
import { fileExists, readText } from '../sync/syncFs.js';
import { cachedTranspileSync } from '../sync/syncTranspile.js';
import { resolveAppImportSync } from './appShims.js';
import { isSvelteAvailable, getSvelteCompilerSync } from './svelte.js';
// ---------------------------------------------------------------------------
// Source rewriting helpers
// ---------------------------------------------------------------------------
// $lib/$app import rewriting inside module sources
export const resolveDollarLibImportsSync = (code, filePath) => {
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
// TypeScript stripping (line-preserving for coverage accuracy)
// ---------------------------------------------------------------------------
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
// ---------------------------------------------------------------------------
// The load hook
// ---------------------------------------------------------------------------
export const loadSync = (url, context, nextLoad) => {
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
    if (isSvelteAvailable() && url.endsWith('.svelte.ts')) {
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
    if (isSvelteAvailable() && url.endsWith('.svelte.js')) {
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
//# sourceMappingURL=load.js.map
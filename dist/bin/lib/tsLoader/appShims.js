/**
 * $app shims and SvelteKit env subpath resolution for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeTempPath } from '../../../lib/svelte/compile/tempFiles.js';
import { findProjectRootSync } from '../sync/syncAliases.js';
import { fileExists, mkdirpSync, readText, writeTextAtomic } from '../sync/syncFs.js';
// ---------------------------------------------------------------------------
// $app shim resolution
// ---------------------------------------------------------------------------
/**
 * Resolve a $app/* import to the built-in shims directory.
 * Returns the absolute shim path or null if no shim exists.
 */
export const resolveAppImportSync = (importPath) => {
    const loaderDir = path.dirname(fileURLToPath(import.meta.url));
    // loaderDir is .../bin/lib/tsLoader - go up three levels to reach .../src or .../dist
    // (one level more than the pre-split tsLoader.ts needed: this module lives
    // in the tsLoader/ subdirectory now)
    const shimsDir = path.join(loaderDir, '..', '..', '..', 'lib', 'svelte', 'shims', '$app');
    const shimPath = path.join(shimsDir, importPath.slice(5));
    const withExtensions = ['.ts', '.js', '/index.ts', '/index.js'];
    for (const ext of withExtensions) {
        if (fileExists(shimPath + ext)) {
            return shimPath + ext;
        }
    }
    return null;
};
// ---------------------------------------------------------------------------
// SvelteKit 3 $app/env/private and $app/env/public subpaths
// ---------------------------------------------------------------------------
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
export const resolveAppEnvSubpathSync = (importPath, sourceFilePath) => {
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
//# sourceMappingURL=appShims.js.map
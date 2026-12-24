/**
 * Package + import-map resolution helpers for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 */
import path from 'node:path';
import is from '@magic/types';
import { getCwd } from '../../../constants.js';
import { fileExists, readText } from '../sync/syncFs.js';
// ---------------------------------------------------------------------------
// # import-map resolution (sync twin of lib/svelte/compile/resolveImportMap)
// ---------------------------------------------------------------------------
export const findNearestPackageJsonSync = (fromPath) => {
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
export const resolveImportMapSpecifierSync = (specifier, pkgJsonPath) => {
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
//# sourceMappingURL=packages.js.map
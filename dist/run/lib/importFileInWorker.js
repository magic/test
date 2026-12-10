var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import is from '@magic/types';
import { loadTestDefines, parseDefineValue } from '../../bin/lib/loadTestDefines.js';
import { armDomLazy } from '../../lib/dom/index.js';
import { toImportError } from '../../lib/importError.js';
import { getViteDefine } from '../../lib/svelte/viteConfig/index.js';
export const importFileInWorker = async (filePath) => {
    try {
        const rootDir = process.cwd();
        const defines = {
            ...(await getViteDefine(filePath)),
            ...(await loadTestDefines(rootDir)),
        };
        const g = globalThis;
        for (const [key, value] of Object.entries(defines)) {
            g[key] = is.string(value) ? parseDefineValue(value) : value;
        }
        // Ensure DOM globals exist in this worker before importing the test
        // file: files that only type-import @magic/test never trigger the index
        // module's arm call. armDomLazy is idempotent and cheap — it installs
        // the tracked timer wrappers + lazy DOM getters so the one-time
        // happy-dom build happens on first real DOM access instead of eagerly
        // in every worker.
        armDomLazy();
        const mod = await import(__rewriteRelativeImportExtension(filePath));
        if (mod && mod.default) {
            return mod.default;
        }
        return mod;
    }
    catch (err) {
        throw toImportError(filePath, err);
    }
};
//# sourceMappingURL=importFileInWorker.js.map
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
import { parentPort, workerData } from 'node:worker_threads';
/**
 * Prewarm worker: imports a slice of component graphs.
 *
 * The Svelte/TS loader must be registered HERE: module.registerHooks() is
 * per-thread (sync hooks are not inherited by worker threads), so the
 * registration the main process did (unit.js → registerLoader) does NOT
 * reach worker threads. Without it, importing a .svelte/.ts URL fails with
 * ERR_UNKNOWN_FILE_EXTENSION ("Unknown file extension \".svelte\"") — the
 * prewarm then silently warms nothing and the noise shows up as a failure
 * under MAGIC_TEST_VERBOSE_ERRORS (.plans/COMPONENTS.md, P6).
 *
 * Prewarm is best-effort: import failures are reported, never fatal — the
 * real test (with a full DOM) will surface genuine errors.
 */
import is from '@magic/types';
const main = async () => {
    const urls = workerData.urls ?? [];
    const results = [];
    try {
        // Same loader the main process registers (resolve + load hooks for .ts /
        // .svelte / svelte-only packages): importing registerLoader registers the
        // synchronous hooks in THIS thread and runs the loader init (DOM, alias
        // warm). Awaited so the hooks are live before the first import races
        // ahead of the registration.
        await import('./registerLoader.js');
    }
    catch (e) {
        // Loader registration failed: imports of .ts/.svelte will fail below and
        // be reported per-URL — the run stays green, the prewarm just doesn't warm.
        if (process.env.MAGIC_TEST_VERBOSE_ERRORS) {
            console.error('[prewarm] loader registration failed:', e);
        }
    }
    for (const url of urls) {
        try {
            await import(__rewriteRelativeImportExtension(url));
            results.push({ url, ok: true });
        }
        catch (e) {
            results.push({ url, ok: false, error: is.instance(e, Error) ? e.message : String(e) });
        }
    }
    parentPort?.postMessage(results);
};
void main();
//# sourceMappingURL=prewarmWorker.js.map
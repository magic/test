/* ---------------------------------------------------------------------------
 * Prewarm a worker's one-time module costs outside any test's timeout budget.
 *
 * The first mount in a fresh worker pays for the whole component graph
 * (compile + import + svelte runtime) — several seconds, much more under
 * machine load. In a batched worker (worker reuse / beforeAll batches) the
 * first test would carry that cost inside its per-test timeout. Importing
 * the first referenced component's compiled module here (no mount, no props)
 * moves ~90% of the cost out of the timeout: later mounts take ~40 ms.
 *
 * Best-effort: any failure is swallowed — the real test surfaces a genuine
 * error at mount time.
 * -------------------------------------------------------------------------- */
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
import { compileSvelteWithWrite } from '../../lib/svelte/compile/compileSvelteWithWrite.js';
import { collectComponentPaths, resolveComponentPath, } from '../../lib/svelte/compile/warmComponentCompiles.js';
/**
 * Import the compiled module of each referenced component (no mount). Warms
 * the worker's module graph + compile caches so the first real mount is fast.
 */
export const prewarmWorkerModules = async (tests) => {
    const refs = new Set();
    collectComponentPaths(tests, refs, new WeakSet());
    for (const ref of refs) {
        try {
            const resolved = await resolveComponentPath(ref);
            if (!resolved) {
                continue;
            }
            const { importUrl } = await compileSvelteWithWrite(resolved);
            await import(__rewriteRelativeImportExtension(importUrl));
        }
        catch {
            // best-effort — the real mount surfaces genuine errors
        }
    }
};
//# sourceMappingURL=prewarmWorkerModules.js.map
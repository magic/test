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
import os from 'node:os';
import path from 'node:path';
/** Is auto-download opted in? */
export const downloadEnabled = (env) => {
    const v = env.MAGIC_TEST_BROWSER_DOWNLOAD;
    return v === '1' || v === 'true';
};
/** Cache directory for downloaded browsers (override: `MAGIC_TEST_BROWSER_CACHE`). */
export const cacheDirFor = (env) => env.MAGIC_TEST_BROWSER_CACHE || path.join(os.homedir(), '.cache', 'magic-test-browsers');
/**
 * Download Chromium (opt-in, cached) and return it as a resolved browser.
 *
 * Throws a clear error when download is not enabled or `@puppeteer/browsers`
 * is not installed.
 */
export const installChromium = async (deps) => {
    if (!downloadEnabled(deps.env)) {
        throw new Error('No system browser found and auto-download is not enabled. ' +
            'Install Chromium/Chrome, or enable download with --browser-download ' +
            '(or MAGIC_TEST_BROWSER_DOWNLOAD=1).');
    }
    const lib = await deps.load();
    if (!lib) {
        throw new Error('Browser auto-download requested but @puppeteer/browsers is not installed. ' +
            'Install it (`npm i -D @puppeteer/browsers`), or use a system browser.');
    }
    const cacheDir = cacheDirFor(deps.env);
    const { executablePath } = await lib.install({
        browser: lib.Browser.CHROMIUM,
        buildId: 'latest',
        cacheDir,
        platform: lib.detectBrowserPlatform(),
    });
    return { executable: executablePath, name: 'chromium', source: 'downloaded' };
};
/** Default loader: lazy dynamic import of `@puppeteer/browsers` (null if absent). */
export const loadPuppeteerBrowsers = async () => {
    try {
        // Non-literal specifier: resolved at runtime, not typechecked here, so the
        // optional dependency is genuinely optional.
        const specifier = '@puppeteer/browsers';
        return (await import(__rewriteRelativeImportExtension(specifier)));
    }
    catch {
        return null;
    }
};
/** Default deps for real use. */
export const createDefaultInstallDeps = () => ({
    env: process.env,
    load: loadPuppeteerBrowsers,
});
//# sourceMappingURL=install.js.map
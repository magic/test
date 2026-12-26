import type { ResolvedBrowser } from './resolveBrowser.js';
/**
 * Browser-install fallback — solves browser-less CI.
 *
 * When no system Chrome-family browser is found and auto-download is opted in
 * (`--browser-download` / `MAGIC_TEST_BROWSER_DOWNLOAD=1`), this downloads a
 * Chromium via `@puppeteer/browsers` into a cache dir (so it happens once) and
 * returns it as a `ResolvedBrowser` with `source: 'downloaded'`.
 *
 * `@puppeteer/browsers` is an **optional** dependency: it is lazily imported
 * only when a download is actually requested, and a missing install produces a
 * clear, actionable error rather than a cryptic module-not-found at runtime.
 *
 * The loader is injected ({@link InstallDeps.load}) so the opt-in gate, cache
 * resolution, missing-dep error and download call are all unit-testable without
 * the dependency present or a real ~150MB download.
 */
/** The slice of `@puppeteer/browsers` this module uses. */
export interface PuppeteerBrowsers {
    install: (opts: {
        browser: unknown;
        buildId: string;
        cacheDir: string;
        platform?: unknown;
    }) => Promise<{
        executablePath: string;
    }>;
    detectBrowserPlatform: () => unknown;
    Browser: {
        CHROMIUM: unknown;
    };
}
export interface InstallDeps {
    env: Record<string, string | undefined>;
    /** Lazily resolve `@puppeteer/browsers`; `null` when not installed. */
    load: () => Promise<PuppeteerBrowsers | null>;
}
/** Is auto-download opted in? */
export declare const downloadEnabled: (env: Record<string, string | undefined>) => boolean;
/** Cache directory for downloaded browsers (override: `MAGIC_TEST_BROWSER_CACHE`). */
export declare const cacheDirFor: (env: Record<string, string | undefined>) => string;
/**
 * Download Chromium (opt-in, cached) and return it as a resolved browser.
 *
 * Throws a clear error when download is not enabled or `@puppeteer/browsers`
 * is not installed.
 */
export declare const installChromium: (deps: InstallDeps) => Promise<ResolvedBrowser>;
/** Default loader: lazy dynamic import of `@puppeteer/browsers` (null if absent). */
export declare const loadPuppeteerBrowsers: () => Promise<PuppeteerBrowsers | null>;
/** Default deps for real use. */
export declare const createDefaultInstallDeps: () => InstallDeps;

/**
 * Browser resolution for browser mode — CDP only, one rule on every OS.
 *
 * There is no Safari/WebDriver path (decided: we test general JS in a real
 * browser, not engine quirks). Chrome, Chromium and Edge all speak CDP and are
 * equivalent here, so resolution is a single preference-ordered probe:
 *
 *   Chromium → Chrome → Edge (Edge is a Windows evergreen last resort)
 *
 * Each candidate is discovered via PATH scan, common absolute locations, and
 * (on Windows) the registry, then **validated** (`<bin> --version`) before use
 * — a broken binary is skipped, not selected. An explicit override
 * (`--browser <path>` / `MAGIC_TEST_BROWSER`) is honoured and still validated.
 *
 * Returns `null` when nothing usable is found; the caller (browser strategy)
 * decides whether to download one or fail/skip.
 *
 * Every probe is injected via {@link ResolveBrowserDeps} so the order,
 * fallbacks and override behaviour are unit-testable without a real browser.
 */
export interface ResolvedBrowser {
    executable: string;
    name: 'chrome' | 'chromium' | 'edge';
    source: 'system' | 'downloaded';
}
export interface ResolveBrowserDeps {
    /** `process.platform`. */
    platform: string;
    /** `process.env` (for `MAGIC_TEST_BROWSER`, Windows `PROGRAMFILES`, …). */
    env: Record<string, string | undefined>;
    /** Does an absolute path exist as a file? */
    exists: (file: string) => boolean;
    /** Find an executable by bare name on `PATH`; absolute path or null. */
    findInPath: (name: string) => string | null;
    /** Windows registry `App Paths\<exe>` default value → path, or null. */
    registryAppPath: (exe: string) => string | null;
    /** Does `<bin> --version` exit 0 within a short timeout? */
    validate: (executable: string) => Promise<boolean>;
}
export interface ResolveBrowserOptions {
    /** Explicit binary (`--browser <path>`); overrides discovery, still validated. */
    browserPath?: string;
}
interface Candidate {
    name: ResolvedBrowser['name'];
    /** Bare names to look for on PATH. */
    bins: string[];
    /** Absolute candidate paths (app bundles, common install roots). */
    absPaths: string[];
    /** Windows registry App Paths exe name, if any. */
    registryExe?: string;
}
/** Preference-ordered candidates for the platform: Chromium → Chrome → Edge. */
export declare const candidates: (platform: string, env: Record<string, string | undefined>) => Candidate[];
/**
 * Resolve a usable CDP browser, or `null` if none is available.
 *
 * Order: explicit override → Chromium → Chrome → Edge, each validated.
 */
export declare const resolveBrowser: (deps: ResolveBrowserDeps, options?: ResolveBrowserOptions) => Promise<ResolvedBrowser | null>;
/**
 * Default dependencies: real fs / PATH / registry / `--version`.
 * `registryAppPath` is Windows-only and best-effort (spawns `reg query`).
 */
export declare const createDefaultDeps: () => ResolveBrowserDeps;
export {};

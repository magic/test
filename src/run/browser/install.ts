import type { ResolvedBrowser } from './resolveBrowser.js'

import os from 'node:os'
import path from 'node:path'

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
    browser: unknown
    buildId: string
    cacheDir: string
    platform?: unknown
  }) => Promise<{ executablePath: string }>
  detectBrowserPlatform: () => unknown
  Browser: { CHROMIUM: unknown }
}

export interface InstallDeps {
  env: Record<string, string | undefined>
  /** Lazily resolve `@puppeteer/browsers`; `null` when not installed. */
  load: () => Promise<PuppeteerBrowsers | null>
}

/** Is auto-download opted in? */
export const downloadEnabled = (env: Record<string, string | undefined>): boolean => {
  const v = env.MAGIC_TEST_BROWSER_DOWNLOAD
  return v === '1' || v === 'true'
}

/** Cache directory for downloaded browsers (override: `MAGIC_TEST_BROWSER_CACHE`). */
export const cacheDirFor = (env: Record<string, string | undefined>): string =>
  env.MAGIC_TEST_BROWSER_CACHE || path.join(os.homedir(), '.cache', 'magic-test-browsers')

/**
 * Download Chromium (opt-in, cached) and return it as a resolved browser.
 *
 * Throws a clear error when download is not enabled or `@puppeteer/browsers`
 * is not installed.
 */
export const installChromium = async (deps: InstallDeps): Promise<ResolvedBrowser> => {
  if (!downloadEnabled(deps.env)) {
    throw new Error(
      'No system browser found and auto-download is not enabled. ' +
        'Install Chromium/Chrome, or enable download with --browser-download ' +
        '(or MAGIC_TEST_BROWSER_DOWNLOAD=1).',
    )
  }

  const lib = await deps.load()
  if (!lib) {
    throw new Error(
      'Browser auto-download requested but @puppeteer/browsers is not installed. ' +
        'Install it (`npm i -D @puppeteer/browsers`), or use a system browser.',
    )
  }

  const cacheDir = cacheDirFor(deps.env)
  const { executablePath } = await lib.install({
    browser: lib.Browser.CHROMIUM,
    buildId: 'latest',
    cacheDir,
    platform: lib.detectBrowserPlatform(),
  })

  return { executable: executablePath, name: 'chromium', source: 'downloaded' }
}

/** Default loader: lazy dynamic import of `@puppeteer/browsers` (null if absent). */
export const loadPuppeteerBrowsers = async (): Promise<PuppeteerBrowsers | null> => {
  try {
    // Non-literal specifier: resolved at runtime, not typechecked here, so the
    // optional dependency is genuinely optional.
    const specifier = '@puppeteer/browsers'
    return (await import(specifier)) as unknown as PuppeteerBrowsers
  } catch {
    return null
  }
}

/** Default deps for real use. */
export const createDefaultInstallDeps = (): InstallDeps => ({
  env: process.env as Record<string, string | undefined>,
  load: loadPuppeteerBrowsers,
})

import type { InstallDeps, PuppeteerBrowsers } from '#src/run/browser/install.js'
import type { Test } from '#src/types.js'

import { cacheDirFor, downloadEnabled, installChromium } from '#src/run/browser/install.js'

const mockDeps = (overrides: Partial<InstallDeps> = {}): InstallDeps => ({
  env: {},
  load: async () => null,
  ...overrides,
})

const makeLib = (executablePath: string) => {
  const calls: Array<{ browser: unknown; buildId: string; cacheDir: string }> = []
  const lib: PuppeteerBrowsers = {
    install: async opts => {
      calls.push({ browser: opts.browser, buildId: opts.buildId, cacheDir: opts.cacheDir })
      return { executablePath }
    },
    detectBrowserPlatform: () => 'linux',
    Browser: { CHROMIUM: 'chromium' },
  }
  return { lib, calls }
}

export default [
  {
    fn: () =>
      downloadEnabled({ MAGIC_TEST_BROWSER_DOWNLOAD: '1' }) === true &&
      downloadEnabled({ MAGIC_TEST_BROWSER_DOWNLOAD: 'true' }) === true &&
      downloadEnabled({}) === false &&
      downloadEnabled({ MAGIC_TEST_BROWSER_DOWNLOAD: '0' }) === false,
    expect: true,
    info: 'downloadEnabled recognises 1/true and rejects unset/other',
  },
  {
    fn: () =>
      cacheDirFor({ MAGIC_TEST_BROWSER_CACHE: '/custom/cache' }) === '/custom/cache' &&
      cacheDirFor({}).endsWith('magic-test-browsers'),
    expect: true,
    info: 'cacheDirFor honours the override and defaults to a magic-test-browsers dir',
  },
  {
    fn: async () => {
      try {
        await installChromium(mockDeps())
        return false
      } catch (e) {
        return e instanceof Error && e.message.includes('--browser-download')
      }
    },
    expect: true,
    info: 'throws an actionable error when download is not enabled',
  },
  {
    fn: async () => {
      try {
        await installChromium(
          mockDeps({ env: { MAGIC_TEST_BROWSER_DOWNLOAD: '1' }, load: async () => null }),
        )
        return false
      } catch (e) {
        return e instanceof Error && e.message.includes('@puppeteer/browsers')
      }
    },
    expect: true,
    info: 'throws a clear error when @puppeteer/browsers is not installed',
  },
  {
    fn: async () => {
      const { lib, calls } = makeLib('/cache/chromium')
      const r = await installChromium(
        mockDeps({
          env: { MAGIC_TEST_BROWSER_DOWNLOAD: '1', MAGIC_TEST_BROWSER_CACHE: '/my/cache' },
          load: async () => lib,
        }),
      )
      return (
        r.executable === '/cache/chromium' &&
        r.name === 'chromium' &&
        r.source === 'downloaded' &&
        calls.length === 1 &&
        calls[0]?.cacheDir === '/my/cache' &&
        calls[0]?.buildId === 'latest'
      )
    },
    expect: true,
    info: 'downloads via the lib, passes the cache dir + buildId, returns a downloaded ResolvedBrowser',
  },
] satisfies Test[]

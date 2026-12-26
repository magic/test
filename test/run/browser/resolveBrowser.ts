import type { ResolveBrowserDeps } from '#src/run/browser/resolveBrowser.js'
import type { Test } from '#src/types.js'

import { candidates, resolveBrowser } from '#src/run/browser/resolveBrowser.js'

/** Injectable probes default to "nothing found, everything valid". */
const mockDeps = (overrides: Partial<ResolveBrowserDeps> = {}): ResolveBrowserDeps => ({
  platform: 'linux',
  env: {},
  exists: () => false,
  findInPath: () => null,
  registryAppPath: () => null,
  validate: async () => true,
  ...overrides,
})

const winEnv = {
  PROGRAMFILES: 'C:\\Program Files',
  'PROGRAMFILES(X86)': 'C:\\Program Files (x86)',
  LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
}

export default [
  // --- override -------------------------------------------------------------
  {
    fn: async () => {
      const r = await resolveBrowser(mockDeps(), { browserPath: '/custom/chrome' })
      return r?.executable === '/custom/chrome' && r.name === 'chrome' && r.source === 'system'
    },
    expect: true,
    info: 'explicit browserPath override is used and named from the path',
  },
  {
    fn: async () => {
      try {
        await resolveBrowser(mockDeps({ validate: async () => false }), {
          browserPath: '/bad/chrome',
        })
        return false
      } catch {
        return true
      }
    },
    expect: true,
    info: 'a non-validating override throws loudly rather than silently falling through',
  },
  {
    fn: async () => {
      const r = await resolveBrowser(mockDeps({ env: { MAGIC_TEST_BROWSER: '/env/chromium' } }))
      return r?.executable === '/env/chromium' && r.name === 'chromium'
    },
    expect: true,
    info: 'MAGIC_TEST_BROWSER env override is honoured',
  },

  // --- preference order + validation ---------------------------------------
  {
    fn: async () => {
      const r = await resolveBrowser(
        mockDeps({
          findInPath: name =>
            name === 'chromium'
              ? '/usr/bin/chromium'
              : name === 'google-chrome'
                ? '/usr/bin/google-chrome'
                : null,
        }),
      )
      return r?.name === 'chromium' && r.executable === '/usr/bin/chromium'
    },
    expect: true,
    info: 'Chromium is preferred over Chrome when both are present',
  },
  {
    fn: async () => {
      const r = await resolveBrowser(
        mockDeps({
          findInPath: name =>
            name === 'chromium'
              ? '/usr/bin/chromium'
              : name === 'google-chrome'
                ? '/usr/bin/google-chrome'
                : null,
          validate: async exe => exe !== '/usr/bin/chromium',
        }),
      )
      return r?.name === 'chrome' && r.executable === '/usr/bin/google-chrome'
    },
    expect: true,
    info: 'a binary that fails --version is skipped in favour of the next candidate',
  },
  {
    fn: async () => {
      const r = await resolveBrowser(mockDeps({ exists: f => f === '/usr/bin/chromium' }))
      return r?.name === 'chromium' && r.executable === '/usr/bin/chromium'
    },
    expect: true,
    info: 'absolute candidate paths are used when PATH has nothing',
  },
  {
    fn: async () => {
      const r = await resolveBrowser(mockDeps())
      return r === null
    },
    expect: true,
    info: 'returns null when no browser is found (caller decides download vs fail/skip)',
  },

  // --- Windows --------------------------------------------------------------
  {
    fn: async () => {
      const r = await resolveBrowser(
        mockDeps({
          platform: 'win32',
          env: winEnv,
          findInPath: name => (name === 'msedge' ? 'C:\\edge\\msedge.exe' : null),
        }),
      )
      return r?.name === 'edge' && r.executable === 'C:\\edge\\msedge.exe'
    },
    expect: true,
    info: 'Edge is found on Windows as the last resort',
  },
  {
    fn: async () => {
      const r = await resolveBrowser(
        mockDeps({
          platform: 'win32',
          env: winEnv,
          exists: f => f === 'C:\\Chrome\\chrome.exe',
          registryAppPath: exe => (exe === 'chrome.exe' ? 'C:\\Chrome\\chrome.exe' : null),
        }),
      )
      return r?.name === 'chrome' && r.executable === 'C:\\Chrome\\chrome.exe'
    },
    expect: true,
    info: 'Windows registry App Paths is used for discovery (Chromium candidate no longer shadows it)',
  },

  // --- candidate shape ------------------------------------------------------
  {
    fn: () => {
      const c = candidates('linux', {})
      return c[0]?.name === 'chromium' && c[1]?.name === 'chrome' && c.length === 2
    },
    expect: true,
    info: 'linux candidate order is Chromium then Chrome (no Edge)',
  },
  {
    fn: () => {
      const c = candidates('win32', winEnv)
      return c.map(x => x.name).join(',') === 'chromium,chrome,edge'
    },
    expect: true,
    info: 'windows candidate order is Chromium, Chrome, Edge',
  },
] satisfies Test[]

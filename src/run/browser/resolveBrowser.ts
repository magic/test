import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import is from '@magic/types'

const execFileAsync = promisify(execFile)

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
 * After system discovery, **browser caches** are scanned: `~/.cache/puppeteer`
 * (or `$PUPPETEER_CACHE_DIR`) and the magic-test cache
 * (`~/.cache/magic-test-browsers` / `$MAGIC_TEST_BROWSER_CACHE`) — so a
 * previously downloaded `npx puppeteer browsers install chromium` (or the
 * runner's own --browser-download) is found without re-downloading.
 *
 * Returns `null` when nothing usable is found; the caller (browser strategy)
 * decides whether to download one or fail/skip.
 *
 * Every probe is injected via {@link ResolveBrowserDeps} so the order,
 * fallbacks and override behaviour are unit-testable without a real browser.
 */

export interface ResolvedBrowser {
  executable: string
  name: 'chrome' | 'chromium' | 'edge'
  source: 'system' | 'downloaded'
}

/** A browser already present in a download cache (puppeteer or magic-test). */
export interface CachedBrowser {
  executable: string
  name: 'chrome' | 'chromium'
}

export interface ResolveBrowserDeps {
  /** `process.platform`. */
  platform: string
  /** `process.env` (for `MAGIC_TEST_BROWSER`, Windows `PROGRAMFILES`, …). */
  env: Record<string, string | undefined>
  /** Does an absolute path exist as a file? */
  exists: (file: string) => boolean
  /** Find an executable by bare name on `PATH`; absolute path or null. */
  findInPath: (name: string) => string | null
  /** Windows registry `App Paths\<exe>` default value → path, or null. */
  registryAppPath: (exe: string) => string | null
  /** Does `<bin> --version` exit 0 within a short timeout? */
  validate: (executable: string) => Promise<boolean>
  /** Already-downloaded browsers in the puppeteer / magic-test caches. */
  cachedBrowsers: () => CachedBrowser[]
}

export interface ResolveBrowserOptions {
  /** Explicit binary (`--browser <path>`); overrides discovery, still validated. */
  browserPath?: string
}

interface Candidate {
  name: ResolvedBrowser['name']
  /** Bare names to look for on PATH. */
  bins: string[]
  /** Absolute candidate paths (app bundles, common install roots). */
  absPaths: string[]
  /** Windows registry App Paths exe name, if any. */
  registryExe?: string
}

const MACOS_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const MACOS_CHROMIUM = '/Applications/Chromium.app/Contents/MacOS/Chromium'

/** Preference-ordered candidates for the platform: Chromium → Chrome → Edge. */
export const candidates = (
  platform: string,
  env: Record<string, string | undefined>,
): Candidate[] => {
  if (platform === 'darwin') {
    return [
      { name: 'chromium', bins: ['chromium'], absPaths: [MACOS_CHROMIUM] },
      { name: 'chrome', bins: ['google-chrome', 'google-chrome-stable'], absPaths: [MACOS_CHROME] },
    ]
  }

  if (platform === 'win32') {
    const pf = env.PROGRAMFILES || 'C:\\Program Files'
    const pf86 = env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'
    const local = env.LOCALAPPDATA || ''
    return [
      {
        name: 'chromium',
        bins: ['chromium'],
        absPaths: [
          path.join(local, 'Chromium', 'Application', 'chrome.exe'),
          path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
        ],
      },
      {
        name: 'chrome',
        bins: ['chrome'],
        absPaths: [
          path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        ],
        registryExe: 'chrome.exe',
      },
      {
        name: 'edge',
        bins: ['msedge'],
        absPaths: [
          path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        ],
        registryExe: 'msedge.exe',
      },
    ]
  }

  // linux (and anything else): PATH + common absolute locations
  return [
    {
      name: 'chromium',
      bins: ['chromium', 'chromium-browser'],
      absPaths: [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium',
        '/usr/lib/chromium/chromium',
      ],
    },
    {
      name: 'chrome',
      bins: [
        'google-chrome',
        'google-chrome-stable',
        'google-chrome-beta',
        'google-chrome-dev',
        'google-chrome-unstable',
      ],
      absPaths: [
        '/opt/google/chrome/chrome',
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
      ],
    },
  ]
}

/** Guess a browser name from an explicit binary path (for overrides). */
const nameFromPath = (file: string): ResolvedBrowser['name'] => {
  const base = path.basename(file).toLowerCase()
  if (base.includes('edge') || base.includes('msedge')) {
    return 'edge'
  }
  if (base.includes('chromium')) {
    return 'chromium'
  }
  return 'chrome'
}

/** Locate one candidate: PATH scan, then absolute paths, then registry. */
const findCandidate = (deps: ResolveBrowserDeps, candidate: Candidate): string | null => {
  for (const bin of candidate.bins) {
    const found = deps.findInPath(bin)
    if (found) {
      return found
    }
  }
  for (const abs of candidate.absPaths) {
    if (abs && deps.exists(abs)) {
      return abs
    }
  }
  if (candidate.registryExe && deps.platform === 'win32') {
    const reg = deps.registryAppPath(candidate.registryExe)
    if (reg && deps.exists(reg)) {
      return reg
    }
  }
  return null
}

/**
 * Cache roots scanned for already-downloaded browsers (deduplicated):
 * the puppeteer cache (where `npx puppeteer browsers install <browser>`
 * puts it) and the magic-test download cache.
 */
export const cacheRoots = (env: Record<string, string | undefined>): string[] => {
  const roots = [
    env.PUPPETEER_CACHE_DIR || path.join(os.homedir(), '.cache', 'puppeteer'),
    env.MAGIC_TEST_BROWSER_CACHE || path.join(os.homedir(), '.cache', 'magic-test-browsers'),
  ]
  return [...new Set(roots)]
}

/** Executable file names worth probing inside a cache (validated later anyway). */
const CACHE_EXE =
  /^(chrome|chromium|chromium-browser|headless_shell|msedge|google chrome( for testing)?)(\.exe)?$/i

/** The `<browser>` dir under a cache root decides the browser name. */
const cacheBrowserName = (dir: string): CachedBrowser['name'] =>
  /chromium/i.test(dir) ? 'chromium' : 'chrome'

const isExecutable = (file: string): boolean => {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Recurse a cache browser dir (buildId → platform → possibly .app bundle). */
const walkCacheDir = (
  dir: string,
  depth: number,
  name: CachedBrowser['name'],
  out: CachedBrowser[],
): void => {
  if (depth > 7) {
    return
  }
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkCacheDir(full, depth + 1, name, out)
    } else if (CACHE_EXE.test(entry.name) && isExecutable(full)) {
      out.push({ executable: full, name })
    }
  }
}

/**
 * Find browsers already downloaded into the puppeteer / magic-test caches.
 * Layout is `<root>/<browser>/<buildId>/<platform>/[.../]chrome` — walked,
 * not hardcoded per buildId (the hash varies). Best-effort: unreadable dirs
 * are skipped; callers still validate with `--version` before use.
 */
export const findCachedBrowsers = (
  env: Record<string, string | undefined> = process.env,
): CachedBrowser[] => {
  const out: CachedBrowser[] = []
  for (const root of cacheRoots(env)) {
    let browserDirs: fs.Dirent[]
    try {
      browserDirs = fs.readdirSync(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const dir of browserDirs) {
      if (dir.isDirectory()) {
        walkCacheDir(path.join(root, dir.name), 0, cacheBrowserName(dir.name), out)
      }
    }
  }
  return out
}

/**
 * Resolve a usable CDP browser, or `null` if none is available.
 *
 * Order: explicit override → Chromium → Chrome → Edge → downloaded caches,
 * each validated.
 */
export const resolveBrowser = async (
  deps: ResolveBrowserDeps,
  options: ResolveBrowserOptions = {},
): Promise<ResolvedBrowser | null> => {
  // Explicit override wins, but is still validated.
  const override = options.browserPath || deps.env.MAGIC_TEST_BROWSER
  if (is.string(override) && override) {
    if (await deps.validate(override)) {
      return { executable: override, name: nameFromPath(override), source: 'system' }
    }
    // An explicitly requested browser that does not validate is a hard error,
    // not a silent fallthrough — surface it so the misconfiguration is loud.
    throw new Error(`--browser / MAGIC_TEST_BROWSER points at a non-working binary: ${override}`)
  }

  for (const candidate of candidates(deps.platform, deps.env)) {
    const found = findCandidate(deps, candidate)
    if (found && (await deps.validate(found))) {
      return { executable: found, name: candidate.name, source: 'system' }
    }
  }

  // Already-downloaded caches (puppeteer / magic-test) — no system browser
  // needed, but still validated before use.
  for (const cached of deps.cachedBrowsers()) {
    if (await deps.validate(cached.executable)) {
      return { executable: cached.executable, name: cached.name, source: 'downloaded' }
    }
  }

  return null
}

/** Validate a binary by running `<bin> --version` (short timeout). */
const validateVersion = async (executable: string): Promise<boolean> => {
  try {
    await execFileAsync(executable, ['--version'], { timeout: 10_000 })
    return true
  } catch {
    return false
  }
}

/** Find an executable by bare name across `PATH`. */
const findInPathReal = (name: string, env: Record<string, string | undefined>): string | null => {
  const pathVar = env.PATH || ''
  const sep = env.Path === undefined ? ':' : ';' // Windows uses `Path`
  for (const dir of pathVar.split(sep)) {
    if (!dir) {
      continue
    }
    const full = path.join(dir, name)
    try {
      fs.accessSync(full, fs.constants.X_OK)
      return full
    } catch {
      // not here — keep looking
    }
  }
  return null
}

/**
 * Default dependencies: real fs / PATH / registry / `--version`.
 * `registryAppPath` is Windows-only and best-effort (spawns `reg query`).
 */
export const createDefaultDeps = (): ResolveBrowserDeps => {
  const env = process.env
  return {
    platform: process.platform,
    env,
    exists: file => {
      try {
        return fs.statSync(file).isFile()
      } catch {
        return false
      }
    },
    findInPath: name => findInPathReal(name, env),
    registryAppPath: exe => {
      if (process.platform !== 'win32') {
        return null
      }
      try {
        const out = execFileSync(
          'reg',
          ['query', `HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`, '/ve'],
          { timeout: 5000, encoding: 'utf8' },
        )
        const match = /REG_SZ\s+(.+)/.exec(out)
        return match?.[1]?.trim() ?? null
      } catch {
        return null
      }
    },
    validate: validateVersion,
    cachedBrowsers: () => findCachedBrowsers(env),
  }
}

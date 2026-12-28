import type { AliasEntry } from '../../../types.js'

import fs from 'node:fs'
import path from 'node:path'

/**
 * Specifier resolution for the browser module graph.
 *
 * Resolves one import specifier, relative to an importing file, to an absolute
 * file path the module server can serve. This is the core primitive of the
 * GraphResolver: the graph walk calls it per import edge.
 *
 * Resolution rules:
 *   - `MAGIC_TEST_BROWSER_ALIAS` pairs win over everything (escape hatch for
 *     virtual modules like SvelteKit's `$app/state` — see below)
 *   - the project vite config's `resolve.alias` (seeded via
 *     {@link setProjectAliases}) is consulted next — the browser graph then
 *     resolves like the dev server, no env plumbing needed
 *   - `http(s)://` URLs     → passed through as remote modules (the browser
 *                              fetches them directly; nothing is walked)
 *   - `node:` builtins      → rejected (cannot run in a browser)
 *   - non-JS assets (.css…) → rejected
 *   - relative (`./`, `../`) → resolved against the importer, trying the
 *                              source extensions + `index.*`
 *   - `#` aliases            → matched against the IMPORTER's nearest
 *                              package.json `imports` field (pattern +
 *                              exact, like Node)
 *   - bare / scoped          → node_modules walk UP FROM THE IMPORTER,
 *                              exports/imports conditions honoured
 *
 * Everything is importer-relative ON PURPOSE: `import.meta.resolve` ignores
 * its parent argument in synchronous Node (the package context is always the
 * CALLING module's), so a consumer's own `#imports` aliases and dependency
 * versions would misresolve through it. The walk below mirrors Node's
 * algorithm for the subset a browser test graph needs.
 *
 * Returns `{ file }` for disk-resolved modules, `{ url }` for remote
 * `http(s)` modules, or `{ error }` with an actionable message. The graph walk
 * fails loudly on any `{ error }` before the browser loads, so a missing
 * mapping is never a silent 404.
 */

export type ResolveResult = { file: string } | { url: string } | { error: string }

/** Remote module specifier — fetched by the browser, never resolved on disk. */
const URL_RE = /^https?:\/\//

const ASSET_RE =
  /\.(css|scss|sass|less|styl|png|jpe?g|gif|webp|avif|bmp|tiff?|ico|svg|woff2?|ttf|eot|otf|mp[34]|wav|ogg|flac|aac|mov|mp4|webm|pdf|zip|gz|br)$/i

const RELATIVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs']
const JS_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs']

/**
 * Resolution conditions for the browser graph, in priority order. `browser`
 * first (the graph is served to Chromium), then the ESM conditions; `node`,
 * `require` and `development` are deliberately absent.
 */
const CONDITIONS = ['browser', 'import', 'module', 'default']

const tryFile = (candidate: string): string | null => {
  try {
    if (fs.statSync(candidate).isFile()) {
      return candidate
    }
  } catch {
    // not there — keep trying
  }
  return null
}

const readJson = (file: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * Candidate paths for a resolved base. Handles the TS-ESM convention where
 * source writes `./x.js` but the file on disk is `x.ts`.
 */
const candidates = (base: string): string[] => {
  const out: string[] = [base]
  const ext = path.extname(base)
  const stem = ext ? base.slice(0, base.length - ext.length) : base
  if (JS_EXTENSIONS.includes(ext)) {
    out.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`)
  } else if (!ext) {
    for (const e of RELATIVE_EXTENSIONS) {
      out.push(stem + e)
    }
  }
  for (const e of RELATIVE_EXTENSIONS) {
    out.push(path.join(base, `index${e}`))
  }
  return out
}

const firstExisting = (base: string): string | null => {
  for (const candidate of candidates(base)) {
    const found = tryFile(candidate)
    if (found) {
      return found
    }
  }
  return null
}

const resolveRelative = (specifier: string, importerFile: string): ResolveResult => {
  const base = path.resolve(path.dirname(importerFile), specifier)
  const found = firstExisting(base)
  return found
    ? { file: found }
    : { error: `cannot resolve relative import "${specifier}" from ${importerFile}` }
}

/** Nearest package.json directory walking up from `startDir`. */
const findPackageRoot = (startDir: string): string | null => {
  let dir = startDir
  for (;;) {
    if (tryFile(path.join(dir, 'package.json'))) {
      return dir
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
}

/**
 * Match a subpath ('.' or './x' / '#x') against an exports/imports value,
 * returning the first matching target string (relative to the package root).
 * Mirrors Node's algorithm for the shapes test graphs actually use: string,
 * condition objects, subpath maps with `*` patterns, and arrays.
 */
const matchExports = (value: unknown, subpath: string): string | null => {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const hit = matchExports(entry, subpath)
      if (hit) {
        return hit
      }
    }
    return null
  }
  if (value === null || typeof value !== 'object') {
    return null
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
  const isSubpathMap = keys.length > 0 && keys.every(k => k.startsWith('.') || k.startsWith('#'))
  if (isSubpathMap) {
    // exact match first
    if (subpath in obj) {
      return matchExports(obj[subpath], subpath)
    }
    // then the longest matching `*` pattern
    let best: { prefix: string; suffix: string; target: unknown } | null = null
    for (const key of keys) {
      const star = key.indexOf('*')
      if (star === -1) {
        continue
      }
      const prefix = key.slice(0, star)
      const suffix = key.slice(star + 1)
      if (
        subpath.startsWith(prefix) &&
        subpath.endsWith(suffix) &&
        subpath.length >= prefix.length + suffix.length &&
        (best === null || prefix.length >= best.prefix.length)
      ) {
        best = { prefix, suffix, target: obj[key] }
      }
    }
    if (best) {
      const matched = subpath.slice(best.prefix.length)
      const pattern = best.suffix ? matched.slice(0, matched.length - best.suffix.length) : matched
      // string targets substitute the matched `*` segment (Node semantics);
      // nested maps/conditions recurse with the pattern as the new subpath
      if (typeof best.target === 'string' && best.target.includes('*')) {
        return best.target.split('*').join(pattern)
      }
      return matchExports(best.target, pattern)
    }
    return null
  }
  // condition object
  for (const condition of CONDITIONS) {
    if (condition in obj) {
      const hit = matchExports(obj[condition], subpath)
      if (hit) {
        return hit
      }
    }
  }
  return null
}

/** Split a bare specifier into package name + subpath ('.' or './x'). */
const splitBare = (specifier: string): { name: string; subpath: string } => {
  const segments = specifier.split('/')
  const name = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? '')
  const rest = specifier.slice(name.length)
  const subpath = rest === '' || rest === '/' ? '.' : `.${rest}`
  return { name, subpath }
}

/**
 * MAGIC_TEST_BROWSER_ALIAS — escape hatch for specifiers that have no file on
 * disk (virtual modules: SvelteKit's `$app/state`, build-time defines).
 *
 * Format: `;`-separated `from=to` pairs. `from` matches exactly, or as a
 * prefix when it ends in `*` (e.g. `$app/*=./stubs/app.js`). `to` is a path
 * (absolute or relative to the cwd — TS candidates apply), an `http(s)://`
 * URL (passed through as a remote module — the import map entry points at
 * the URL and the browser fetches it directly), or a bare specifier
 * resolved from the cwd. Pairs are checked BEFORE every other rule, so an
 * alias also overrides `node:` builtins when a stub is genuinely better.
 *
 * Examples:
 *   MAGIC_TEST_BROWSER_ALIAS='$app/state=./build/stubs/app-state.js'
 *   MAGIC_TEST_BROWSER_ALIAS='three=http://localhost:8006/three.js'
 */
const ALIAS_ENV = 'MAGIC_TEST_BROWSER_ALIAS'

let aliasCache: { raw: string; pairs: [from: string, to: string][] } | null = null

const getAliases = (): [from: string, to: string][] => {
  const raw = process.env[ALIAS_ENV] ?? ''
  if (!aliasCache || aliasCache.raw !== raw) {
    const pairs: [string, string][] = []
    for (const pair of raw.split(';')) {
      const trimmed = pair.trim()
      if (!trimmed) {
        continue
      }
      const eq = trimmed.indexOf('=')
      if (eq === -1) {
        continue
      }
      const from = trimmed.slice(0, eq).trim()
      const to = trimmed.slice(eq + 1).trim()
      if (from && to) {
        pairs.push([from, to])
      }
    }
    aliasCache = { raw, pairs }
  }
  return aliasCache.pairs
}

/**
 * Shared target handling for both alias sources (env pairs and project
 * vite-config entries): a URL passes through as a remote module; a path gets
 * the TS candidate treatment; anything else is a bare specifier resolved from
 * the cwd. `source` only names the origin in error messages.
 */
const aliasTarget = (target: string, specifier: string, source: string): ResolveResult => {
  // URL target — remote module, passed straight through to the import map
  if (URL_RE.test(target)) {
    return { url: target }
  }
  // path target (absolute or cwd-relative, with or without ./) or a bare
  // specifier resolved from the cwd — decided by disk presence
  const asPath = path.resolve(process.cwd(), target)
  const isPath = target.startsWith('/') || tryFile(asPath) !== null
  if (isPath) {
    const found = firstExisting(asPath)
    if (!found) {
      return { error: `${source} target for "${specifier}" not found on disk: ${target}` }
    }
    return { file: found }
  }
  const resolved = resolveBarePackage(target, path.join(process.cwd(), '_alias.js'))
  if ('error' in resolved) {
    return { error: `${source} target for "${specifier}" does not resolve: ${resolved.error}` }
  }
  return { file: resolved.file }
}

const resolveAlias = (specifier: string): ResolveResult | null => {
  const pairs = getAliases()
  if (pairs.length === 0) {
    return null
  }
  let target: string | null = null
  for (const [from, to] of pairs) {
    if (from.endsWith('*')) {
      const prefix = from.slice(0, -1)
      if (specifier.startsWith(prefix)) {
        target = to.includes('*') ? to.split('*').join(specifier.slice(prefix.length)) : to
        break
      }
    } else if (specifier === from) {
      target = to
      break
    }
  }
  if (target === null) {
    return null
  }
  return aliasTarget(target, specifier, ALIAS_ENV)
}

/**
 * Project aliases — the project vite config's `resolve.alias`, seeded by the
 * runner (see ./projectAliases.ts) BEFORE any graph is built. Match semantics
 * mirror the node-side alias stack (bin/lib/sync/syncAliases.ts): exact
 * string find, `find + '/'` prefix (subpath imports), or RegExp find with
 * `$1`-style replacement substitution. `MAGIC_TEST_BROWSER_ALIAS` pairs are
 * checked BEFORE these and still win — the env stays the escape hatch.
 */
let projectAliases: AliasEntry[] = []

export const setProjectAliases = (entries: AliasEntry[]): void => {
  projectAliases = entries
}

const PROJECT_ALIAS_SOURCE = 'vite config resolve.alias'

const resolveProjectAlias = (specifier: string): ResolveResult | null => {
  if (projectAliases.length === 0) {
    return null
  }
  let target: string | null = null
  for (const { find, replacement } of projectAliases) {
    if (find instanceof RegExp) {
      if (find.test(specifier)) {
        target = specifier.replace(find, replacement)
        break
      }
      continue
    }
    if (specifier === find) {
      target = replacement
      break
    }
    if (specifier.startsWith(`${find}/`)) {
      target = specifier.replace(find, replacement)
      break
    }
  }
  if (target === null) {
    return null
  }
  return aliasTarget(target, specifier, PROJECT_ALIAS_SOURCE)
}

/**
 * Bare / scoped specifier: walk node_modules up from the IMPORTER (so the
 * consumer's own dependency versions win), honour `exports` (browser/import/
 * module conditions) or `main`, then apply the TS-ESM candidates.
 */
const resolveBarePackage = (
  specifier: string,
  importerFile: string,
): { file: string } | { error: string } => {
  const { name, subpath } = splitBare(specifier)
  const fail = (): { error: string } => ({
    error: `cannot resolve import "${specifier}" from ${importerFile}`,
  })

  // self-reference: the importer's own package may resolve its name
  const importerRoot = findPackageRoot(path.dirname(importerFile))
  if (importerRoot) {
    const own = readJson(path.join(importerRoot, 'package.json'))
    if (own && own.name === name) {
      const rel =
        own.exports !== undefined
          ? matchExports(own.exports, subpath)
          : subpath === '.'
            ? ((typeof own.main === 'string' ? own.main : null) ?? 'index.js')
            : null
      if (rel) {
        const found = firstExisting(path.resolve(importerRoot, rel))
        if (found) {
          return { file: found }
        }
      }
      return fail()
    }
  }

  let dir = path.dirname(importerFile)
  for (;;) {
    const pkgDir = path.join(dir, 'node_modules', name)
    const pkgJsonFile = path.join(pkgDir, 'package.json')
    if (tryFile(pkgJsonFile)) {
      const json = readJson(pkgJsonFile)
      if (!json) {
        return fail()
      }
      const rel =
        json.exports !== undefined
          ? matchExports(json.exports, subpath)
          : subpath === '.'
            ? ((typeof json.main === 'string' ? json.main : null) ?? 'index.js')
            : null
      if (rel) {
        const found = firstExisting(path.resolve(pkgDir, rel))
        if (found) {
          return { file: found }
        }
      }
      return fail()
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      return fail()
    }
    dir = parent
  }
}

/**
 * `#` alias: match against the IMPORTER's nearest package.json `imports`.
 */
const resolveHashAlias = (specifier: string, importerFile: string): ResolveResult => {
  const root = findPackageRoot(path.dirname(importerFile))
  if (!root) {
    return {
      error: `cannot resolve import "${specifier}" from ${importerFile} (no package.json above the importer)`,
    }
  }
  const json = readJson(path.join(root, 'package.json'))
  const imports = json?.imports
  const rel = imports !== undefined ? matchExports(imports, specifier) : null
  if (!rel || !rel.startsWith('./')) {
    return {
      error: `cannot resolve import "${specifier}" from ${importerFile} (not defined in ${path.join(root, 'package.json')})`,
    }
  }
  const found = firstExisting(path.resolve(root, rel))
  return found
    ? { file: found }
    : { error: `cannot resolve import "${specifier}" from ${importerFile}` }
}

/**
 * Resolve one specifier relative to `importerFile`.
 */
export const resolveSpecifier = (specifier: string, importerFile: string): ResolveResult => {
  const aliased = resolveAlias(specifier)
  if (aliased) {
    return aliased
  }
  const projectAliased = resolveProjectAlias(specifier)
  if (projectAliased) {
    return projectAliased
  }
  if (specifier.startsWith('node:')) {
    return { error: `node builtin "${specifier}" cannot run in a browser` }
  }
  // remote module — the browser fetches it directly, nothing to resolve
  if (URL_RE.test(specifier)) {
    return { url: specifier }
  }
  if (ASSET_RE.test(specifier)) {
    return { error: `"${specifier}" is a non-JS asset and cannot be imported as a module` }
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return resolveRelative(specifier, importerFile)
  }
  if (specifier.startsWith('#')) {
    return resolveHashAlias(specifier, importerFile)
  }
  return resolveBarePackage(specifier, importerFile)
}

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/**
 * Specifier resolution for the browser module graph.
 *
 * Resolves one import specifier, relative to an importing file, to an absolute
 * file path the module server can serve. This is the core primitive of the
 * GraphResolver: the graph walk calls it per import edge.
 *
 * Resolution rules (mirroring the plan's Option B):
 *   - `node:` builtins      → rejected (cannot run in a browser)
 *   - non-JS assets (.css…) → rejected
 *   - relative (`./`, `../`) → resolved against the importer, trying the
 *                              source extensions + `index.*`
 *   - bare / scoped / `#alias` → Node resolution via `createRequire`, which
 *                              honours package.json `exports` / `imports`
 *
 * Returns `{ file }` on success or `{ error }` with an actionable message. The
 * graph walk fails loudly on any `{ error }` before the browser loads, so a
 * missing mapping is never a silent 404.
 */

export type ResolveResult = { file: string } | { error: string }

const ASSET_RE =
  /\.(css|scss|sass|less|styl|png|jpe?g|gif|webp|avif|bmp|tiff?|ico|svg|woff2?|ttf|eot|otf|mp[34]|wav|ogg|flac|aac|mov|mp4|webm|pdf|zip|gz|br)$/i

const RELATIVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs']
const JS_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs']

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

/**
 * Candidate paths for a resolved relative base. Handles the TS-ESM convention
 * where source writes `./x.js` but the file on disk is `x.ts`.
 */
const relativeCandidates = (base: string): string[] => {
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

const resolveRelative = (specifier: string, importerFile: string): ResolveResult => {
  const base = path.resolve(path.dirname(importerFile), specifier)
  for (const candidate of relativeCandidates(base)) {
    const found = tryFile(candidate)
    if (found) {
      return { file: found }
    }
  }
  return { error: `cannot resolve relative import "${specifier}" from ${importerFile}` }
}

const resolveBare = (specifier: string, importerFile: string): ResolveResult => {
  try {
    // ESM resolution honours "import" conditions that createRequire/require
    // cannot — e.g. @magic/types exports only an "import" condition, so
    // require.resolve throws ERR_PACKAGE_PATH_NOT_EXPORTED.
    //
    // Resolved with the IMPORTER as parent: bare specifiers then walk
    // node_modules from the importer's location, and `#` aliases resolve
    // against the importer's package "imports" field — not this package's.
    // The zero-arg form resolves relative to THIS module, which misresolves
    // a consumer's own `#imports` aliases (they would be looked up in
    // @magic/test's package.json).
    const parent = pathToFileURL(importerFile).href
    const file = fileURLToPath(import.meta.resolve(specifier, parent))
    if (tryFile(file)) {
      return { file }
    }
    // TS-ESM convention through package "imports"/"exports" maps: the map
    // points at `x.js`, the disk has `x.ts` (same fallback the server applies
    // to relative specifiers — those bypass the import map entirely).
    const ext = path.extname(file)
    if (JS_EXTENSIONS.includes(ext)) {
      const stem = file.slice(0, file.length - ext.length)
      for (const candidate of [`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`]) {
        const found = tryFile(candidate)
        if (found) {
          return { file: found }
        }
      }
    }
    return { file }
  } catch {
    return { error: `cannot resolve import "${specifier}" from ${importerFile}` }
  }
}

/**
 * Resolve one specifier relative to `importerFile`.
 */
export const resolveSpecifier = (specifier: string, importerFile: string): ResolveResult => {
  if (specifier.startsWith('node:')) {
    return { error: `node builtin "${specifier}" cannot run in a browser` }
  }
  if (ASSET_RE.test(specifier)) {
    return { error: `"${specifier}" is a non-JS asset and cannot be imported as a module` }
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return resolveRelative(specifier, importerFile)
  }
  return resolveBare(specifier, importerFile)
}

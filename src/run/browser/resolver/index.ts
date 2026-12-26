import fs from 'node:fs'

import { parseAst } from '../../../lib/analysis/parseAst.js'
import { resolveSpecifier } from './resolveSpecifier.js'

/**
 * GraphResolver — walks the browser import graph from an entry file.
 *
 * Resolves every import specifier (relative, bare, scoped, `#`-alias, deep)
 * to an absolute file path via {@link resolveSpecifier}, recursing transitively
 * (including into node_modules). Produces the import map the runner page needs:
 * every bare / scoped / alias specifier → its served `/@fs/` URL.
 *
 * Relative specifiers need no import-map entry — they resolve natively in the
 * browser because served URLs are path-preserving (`/@fs<abs>` keeps the
 * directory structure, so `./sibling.js` from `/@fs/a/b/x.js` resolves to
 * `/@fs/a/b/sibling.js`).
 *
 * Fails loudly on any unresolvable specifier (node: builtin, asset, or a
 * package Node cannot resolve) — never a silent browser 404.
 *
 * Thin-slice scope: static import/export declarations. Dynamic `import()`
 * expressions are not yet walked.
 */

export interface BrowserGraph {
  /** Bare / scoped / alias specifier → served `/@fs/` URL. */
  importMap: Record<string, string>
}

/** Path-preserving served URL for an absolute file path. */
export const urlFor = (absPath: string): string => `/@fs${absPath}`

/**
 * Extract module specifiers (import / export sources) from source code.
 *
 * Uses the framework's oxc-backed {@link parseAst}. Reads each top-level
 * declaration's `source.value`; works for both TS and JS.
 */
export const getImportSpecifiers = (code: string, filename: string): string[] => {
  const ast = parseAst(code, filename)
  const sources: string[] = []
  for (const node of ast.body as Array<{ source?: { value?: unknown } }>) {
    const value = node.source?.value
    if (typeof value === 'string') {
      sources.push(value)
    }
  }
  return sources
}

/**
 * Walk the import graph from `entry` and build the import map.
 *
 * @throws on any unresolvable specifier (with the importing file for context).
 */
export const buildGraph = (entry: string): BrowserGraph => {
  const importMap: Record<string, string> = {}
  const visited = new Set<string>()
  const queue: string[] = [entry]

  while (queue.length > 0) {
    const file = queue.shift() as string
    if (visited.has(file)) {
      continue
    }
    visited.add(file)

    const code = fs.readFileSync(file, 'utf8')
    for (const spec of getImportSpecifiers(code, file)) {
      const result = resolveSpecifier(spec, file)
      if ('error' in result) {
        throw new Error(`[browser graph] ${result.error} (imported from ${file})`)
      }
      // Bare / scoped / alias specifiers need an import-map entry; relative
      // ones resolve natively via the path-preserving /@fs/ URL scheme.
      if (!spec.startsWith('./') && !spec.startsWith('../')) {
        importMap[spec] = urlFor(result.file)
      }
      if (!visited.has(result.file)) {
        queue.push(result.file)
      }
    }
  }

  return { importMap }
}

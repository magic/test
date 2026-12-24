/**
 * Svelte-only-package strategies for the import resolver — extracted from
 * src/lib/svelte/compile/resolveAndCompileImport.ts (OPEN_ISSUES §7
 * "suggested refactor targets": one strategy per classifier branch).
 *
 * Shared by the resolution phase (scoped/bare package branches) and the
 * post-resolution phase (the env-gated on-demand barrel check).
 */

import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { ResolveAndCompileResult } from '../../../../types.js'
import type { PackageExportResolve } from '../resolvePackageExport.js'

import { existsCached } from '../../../caches/pathCache.js'
import { extractPureNamedImportsFromCode } from '../astParse.js'
import { extractNamedImportsFromCode, isSvelteBarrel } from '../exportAnalysis.js'
import {
  compileSvelteOnlyExport,
  buildOnDemandSvelteBarrel,
} from '../resolveSvelteOnlyExports.js'

// On-demand svelte-barrel loading (env-gated via MAGIC_TEST_LAZY_BARREL=1).
// When enabled, an import that resolves to a node_modules svelte barrel AND whose
// usage is a pure named import where every name resolves to a .svelte file is
// pointed at a MINIMAL barrel containing only the touched components, instead of
// the whole eager graph. node_modules-only; any uncertainty falls back to the
// current (eager) behavior.
export const isNodeModulesPath = (p: string): boolean =>
  p.includes(`${path.sep}node_modules${path.sep}`)

/**
 * Shared svelte-only-package handling for scoped/bare imports: svelte-only
 * packages are stubbed, otherwise the import is pointed at an on-demand
 * minimal barrel (MAGIC_TEST_LAZY_BARREL=1) or the compiled export. Returns
 * null when the resolution is not svelte-only (caller falls through to its
 * plain-package handling).
 */
export const resolveSvelteOnlyImport = async (
  resolved: PackageExportResolve,
  importPath: string,
  sourceDir: string,
  importChain: string[],
  code: string | undefined,
): Promise<ResolveAndCompileResult | null> => {
  if (!resolved.isSvelteOnly || !resolved.resolvedPath) {
    return null
  }
  if (resolved.isSvelteOnlyPackage) {
    // Svelte-only package (only has svelte export, no import/node condition):
    // keep the bare import as-is in the compiled output. The runtime loader
    // resolves these through compileSvelteFile (tsLoader's scoped and
    // unscoped svelte-only blocks, .plans/COMPONENTS.md P1). The old stub
    // (`const X = {}`, added in 94fb1c8a before the loader could resolve
    // svelte-only packages) silently replaced the component with an empty
    // object, breaking every test that rendered it (e.g. svelte-easy-crop).
    return {
      filePath: importPath,
      js: '',
      url: null,
      skipProcessing: true,
    }
  }
  let onDemandUrl: string | null = null
  if (process.env.MAGIC_TEST_LAZY_BARREL === '1' && code) {
    const namedImports = extractNamedImportsFromCode(code, importPath)
    if (namedImports.length > 0) {
      onDemandUrl = await buildOnDemandSvelteBarrel(resolved.resolvedPath, sourceDir, namedImports)
    }
  }
  if (onDemandUrl) {
    return { filePath: importPath, js: '', url: onDemandUrl }
  }
  const compiledPath = await compileSvelteOnlyExport(
    resolved.resolvedPath,
    sourceDir,
    undefined,
    importChain,
  )
  const compiledUrl = pathToFileURL(compiledPath).href
  return { filePath: importPath, js: '', url: compiledUrl }
}

export const maybeOnDemandBarrel = async (
  entryPath: string | null | undefined,
  sourceDir: string,
  sourceCode: string | undefined,
  importPath: string,
): Promise<string | null> => {
  if (process.env.MAGIC_TEST_LAZY_BARREL !== '1') {
    return null
  }
  if (!entryPath || !isNodeModulesPath(entryPath)) {
    return null
  }
  const ext = path.extname(entryPath)
  if (ext !== '.js' && ext !== '.mjs') {
    return null
  }
  if (!(await existsCached(entryPath))) {
    return null
  }
  if (!(await isSvelteBarrel(entryPath))) {
    return null
  }
  if (!sourceCode) {
    return null
  }
  // Only pure named imports (no default/namespace/side-effect) can be safely
  // rewritten to per-export file imports. `sourceCode` is the compiled module
  // source (valid JS) being processed, so its specifiers are authoritative.
  const importedNames = extractPureNamedImportsFromCode(sourceCode, importPath)
  if (!importedNames || importedNames.length === 0) {
    return null
  }
  try {
    return await buildOnDemandSvelteBarrel(entryPath, sourceDir, importedNames)
  } catch {
    return null
  }
}
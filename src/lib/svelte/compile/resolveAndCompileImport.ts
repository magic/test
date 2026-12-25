import type { ResolveAndCompileResult } from '../../../types.js'

import { pendingPromises } from '../../caches/cache.js'
import { traceStart, traceEnd } from '../../trace/timing.js'
import { ddl } from './ddl.js'
import { compileResolvedImport } from './resolveAndCompileImport/compile.js'
import { resolveImportPath, type ResolveCtx } from './resolveAndCompileImport/resolve.js'

/**
 * Resolve an import specifier and produce the module form the loader/
 * processImports can use (compiled temp url, file url, asset url, or a
 * skip/remove directive).
 *
 * Decomposition (OPEN_ISSUES §7 "suggested refactor targets" — one strategy
 * per classifier branch):
 *   - resolveAndCompileImport/resolve.ts  — the resolution phase: # import-map,
 *     $app shims, svelte client, scoped/bare packages, vite aliases, relative
 *     paths, extension/directory/existence normalization, per-specifier memo.
 *   - resolveAndCompileImport/compile.ts  — the compile phase: CSS/asset
 *     classification, on-demand barrel, svelte barrel compile, url
 *     passthroughs, full svelte compile with the cache/lock/persistent-record
 *     pipeline.
 *   - resolveAndCompileImport/svelteOnly.ts — the svelte-only-package and
 *     on-demand-barrel strategies shared by both phases.
 *
 * This module keeps the public entry (trace wrapper), the concurrent-request
 * dedup, and the phase orchestration.
 */
export const resolveAndCompileImport = async (
  importPath: string,
  sourceDir: string,
  sourceFilePath: string,
  importChain: string[] = [],
  code?: string,
): Promise<ResolveAndCompileResult> => {
  const id = traceStart(`resolveAndCompileImport ${importPath.split('/').pop() || importPath}`)
  try {
    return await resolveAndCompileImportImpl(
      importPath,
      sourceDir,
      sourceFilePath,
      importChain,
      code,
    )
  } finally {
    traceEnd(id)
  }
}

const resolveAndCompileImportImpl = async (
  importPath: string,
  sourceDir: string,
  sourceFilePath: string,
  importChain: string[] = [],
  code?: string,
): Promise<ResolveAndCompileResult> => {
  // Deduplicate concurrent requests using shared pendingPromises map
  // Include sourceFilePath in dedup key to prevent deadlock when the same file
  // is being resolved from different import contexts (e.g., self-import)
  const dedupKey = `resolve:${importPath}:${sourceDir}:${sourceFilePath}`
  const pending = pendingPromises.get(dedupKey) as Promise<ResolveAndCompileResult> | undefined
  if (pending) {
    ddl('resolve PENDING-HIT ' + importPath.split('/').pop() || importPath)
    return pending
  }

  const promise = resolveAndCompileImportImplCore(
    importPath,
    sourceDir,
    sourceFilePath,
    importChain,
    code,
  )
  pendingPromises.set(dedupKey, promise)
  try {
    return await promise
  } finally {
    pendingPromises.delete(dedupKey)
  }
}

const resolveAndCompileImportImplCore = async (
  importPath: string,
  sourceDir: string,
  sourceFilePath: string,
  importChain: string[] = [],
  code?: string,
): Promise<ResolveAndCompileResult> => {
  const ctx: ResolveCtx = { importPath, sourceDir, sourceFilePath, importChain, code }

  const outcome = await resolveImportPath(ctx)
  if ('early' in outcome) {
    return outcome.early
  }
  if (!('resolvedPath' in outcome)) {
    return { filePath: importPath, js: '', url: null, skipProcessing: true }
  }
  return compileResolvedImport(ctx, outcome.resolvedPath)
}

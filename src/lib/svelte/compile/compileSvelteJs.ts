import { pathToFileURL } from 'node:url'

import fs from '@magic/fs'

import { processImports } from './processImports.js'
import { writeTempFile } from './tempFiles.js'
import { transformForNode } from './transformForNode.js'

// Svelte is optional - only required when .svelte.js files are involved.
let compilerPromise: Promise<typeof import('svelte/compiler')> | null = null

const getCompileModule = (): Promise<typeof import('svelte/compiler')> => {
  if (!compilerPromise) {
    compilerPromise = import('svelte/compiler')
  }
  return compilerPromise
}

/**
 * Compile a rune-bearing `.svelte.js` module (Svelte 5 runes in plain .js):
 * `compileModule` + import rewriting + the Node transform, written through
 * the shared temp-file layer (computeTempPath: CACHE_DIR mirror layout) so
 * every compile path produces the same artifact location.
 *
 * Shared by the synchronous loader hooks (via the bridge worker — the sync
 * `load`/`resolve` hooks cannot await the async import-resolution stack) and
 * available to async callers directly.
 */
export const compileSvelteJs = async (resolvedPath: string, source?: string): Promise<string> => {
  const src = source ?? (await fs.readFile(resolvedPath, 'utf-8'))
  const compiler = await getCompileModule()
  const result = compiler.compileModule(src, { filename: resolvedPath })
  const jsCode = String(result.js.code)
  const processed = await processImports(jsCode, resolvedPath)
  const transformed = transformForNode(processed, resolvedPath)
  return pathToFileURL(await writeTempFile(resolvedPath, transformed)).href
}

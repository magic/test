import is from '@magic/types'

import { loadTestDefines, parseDefineValue } from '../../bin/lib/loadTestDefines.js'
import { initDOM } from '../../lib/dom/index.js'
import { toImportError } from '../../lib/importError.js'
import { getViteDefine } from '../../lib/svelte/viteConfig/index.js'

export const importFileInWorker = async (filePath: string): Promise<unknown> => {
  try {
    const rootDir = process.cwd()
    const defines = {
      ...(await getViteDefine(filePath)),
      ...(await loadTestDefines(rootDir)),
    }
    const g = globalThis as Record<string, unknown>
    for (const [key, value] of Object.entries(defines)) {
      g[key] = typeof value === 'string' ? parseDefineValue(value) : value
    }

    // Ensure DOM globals exist in this worker before importing the test
    // file: files that only type-import @magic/test never trigger the index
    // module's initDOM() call. initGlobals is idempotent.
    initDOM()

    const mod = await import(filePath)
    if (mod && mod.default) {
      return mod.default
    }
    return mod
  } catch (err) {
    throw toImportError(filePath, err)
  }
}

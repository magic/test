import type { CodeEdit } from './adjustSourceMap.js'

import crypto from 'node:crypto'
import path from 'node:path'

import log from '@magic/log'
import is from '@magic/types'

import { LRUCache } from '../../caches/LRUCache.js'
import { traceStart, traceEnd } from '../../trace/timing.js'
import { isAssetFile } from './assets.js'
import { extractImportsSync } from './astParse.js'
import { ddl } from './ddl.js'
import { parallelMap, MAX_CONCURRENT } from './parallelMap.js'
import { resolveAndCompileImport } from './resolveAndCompileImport.js'

// Cache for processImports results (key: codeHash:sourceFilePath)
const processImportsCache = new LRUCache<{ code: string; result: ProcessImportsResult }>(4096)

export interface ProcessImportsResult {
  code: string
  /**
   * The rewrites applied to `code`, in `code` coordinates (positions refer to
   * the INPUT string — replacements are applied start-descending, so earlier
   * positions stay valid). Feed them to adjustSourceMap so the component's
   * source map survives the import rewrites (.plans/COMPONENTS.md, P5).
   */
  edits: CodeEdit[]
}

export const processImports = async (
  code: string,
  sourceFilePath: string,
  importChain: string[] = [],
  /** Bypass the (filePath, code-hash) result cache. Used when re-running
   *  resolution after known-bad external state (e.g. a compiled dependency
   *  artifact was deleted) — the cached rewrite would still point at the
   *  stale artifacts even though the source code is unchanged. */
  force: boolean = false,
): Promise<string> => {
  const { code: result } = await processImportsWithEdits(code, sourceFilePath, importChain, force)
  return result
}

export const processImportsWithEdits = async (
  code: string,
  sourceFilePath: string,
  importChain: string[] = [],
  force: boolean = false,
): Promise<ProcessImportsResult> => {
  // Skip caching if importChain is non-empty (might depend on circular deps)
  if (importChain.length === 0 && !force) {
    const cacheKey = `${sourceFilePath}:${crypto.createHash('md5').update(code).digest('hex')}`
    const cached = processImportsCache.get(cacheKey)
    if (cached && cached.code === code) {
      return cached.result
    }
    const result = await processImportsImplWithEdits(code, sourceFilePath, importChain)
    processImportsCache.set(cacheKey, { code, result })
    return result
  }

  const id = traceStart(`processImports ${path.basename(sourceFilePath)}`)
  try {
    return await processImportsImplWithEdits(code, sourceFilePath, importChain)
  } finally {
    traceEnd(id)
  }
}

const processImportsImplWithEdits = async (
  code: string,
  sourceFilePath: string,
  importChain: string[] = [],
): Promise<ProcessImportsResult> => {
  let processedCode = code
  const edits: CodeEdit[] = []
  /** Record a rewrite (input coordinates) when it changes anything. */
  const recordEdit = (start: number, end: number, text: string): void => {
    if (text !== code.slice(start, end)) {
      edits.push({ start, end, text })
    }
  }
  const sourceDir = path.dirname(sourceFilePath)

  // Use AST-based import extraction (handles comments automatically)
  const astImports = extractImportsSync(code)
  const imports = astImports
    .filter(imp => imp.type === 'static' || imp.type === 'namespace' || imp.type === 'sideEffect')
    .filter(imp => imp.source != null)
    .map(imp => ({
      imported: imp.specifiers,
      stub: imp.stub,
      path: imp.source,
      type: imp.type,
      full: imp.originalText,
      start: imp.start,
      end: imp.end,
      localNames: imp.localNames,
    }))

  const importCount = imports.length

  // Parallelize import resolution
  // Add current sourceFilePath to chain to detect circular imports
  const chainWithCurrent = [...importChain, sourceFilePath]

  const results = await parallelMap(
    imports.map((item, i) => ({ item, index: i })),
    async ({ item, index }) => {
      const { imported, stub, path: importPath, start, end, type, localNames } = item
      if (item.type === 'sideEffect') {
        // Side-effect imports (no specifiers): CSS/asset imports have no
        // Node.js equivalent → drop the statement; JS side-effect imports
        // resolve natively → keep as-is.
        const base = importPath.split('?')[0] ?? importPath
        if (/\.(css|scss|sass|less|styl|pcss)$/i.test(base) || isAssetFile(base)) {
          return {
            imported,
            stub,
            importPath,
            start,
            end,
            type,
            localNames,
            result: { filePath: importPath, js: '', url: null, removeImport: true },
          }
        }
        return {
          imported,
          stub,
          importPath,
          start,
          end,
          type,
          localNames,
          result: { filePath: importPath, js: '', url: null, skipProcessing: true },
        }
      }
      ddl('resolve ' + importPath + ' <- ' + path.basename(sourceFilePath))
      const resolveId = traceStart(
        `resolve.import[${index + 1}/${importCount}] ${importPath.split('/').pop() || importPath}`,
      )
      try {
        const result = await resolveAndCompileImport(
          importPath,
          sourceDir,
          sourceFilePath,
          chainWithCurrent,
          code,
        )
        traceEnd(resolveId)
        return { imported, stub, importPath, start, end, type, localNames, result }
      } catch (e) {
        traceEnd(resolveId, 'ERROR')
        const message = is.error(e) ? e.message : String(e)
        log.error('Could not resolve import', importPath, message)
        throw e
      }
    },
    MAX_CONCURRENT,
  )

  // Apply replacements in order (sequential to avoid conflicts)
  // Sort by start position descending so replacements don't affect later positions
  const sortedResults = results.sort((a, b) => b.start - a.start)

  for (const { imported, stub, start, end, result, type, localNames } of sortedResults) {
    // Handle circular imports - keep the import statement for self-referencing.
    // Removing the import breaks self-references because Svelte compilers rename exports
    // (e.g., RenderJSX -> RenderJSX_1) but internal code still references the original name.
    // Node.js handles circular imports fine when the module is already loaded.
    // We just need to skip processing to avoid breaking the self-reference.
    const normalizedSource = path.resolve(sourceFilePath)
    const normalizedResult = path.resolve(result.filePath)
    if (normalizedSource === normalizedResult) {
      // Self-referencing import - skip processing, keep the import as-is
      // so internal calls to the imported name work correctly
      continue
    }

    if ('skipProcessing' in result && result.skipProcessing) {
      const isSvelteOnlyPackage = 'isSvelteOnlyPackage' in result && result.isSvelteOnlyPackage
      if (isSvelteOnlyPackage) {
        // Use AST position for direct replacement. `stub` is a const
        // declarator list matching every local binding (default + named +
        // namespace), so all import shapes produce a valid statement.
        // The range includes the original semicolon, so add our own.
        const stubText = `const ${stub};`
        processedCode = processedCode.slice(0, start) + stubText + processedCode.slice(end)
        recordEdit(start, end, stubText)
      }
      continue
    }

    // Side-effect asset imports (CSS and friends) — drop the statement
    if ('removeImport' in result && result.removeImport) {
      processedCode = processedCode.slice(0, start) + processedCode.slice(end)
      recordEdit(start, end, '')
      continue
    }

    // Asset imports (svg/png/fonts/…): the module form of a binary asset
    // is a url string (bundler semantics) — replace the import statement
    // with const declarators binding the url. Namespace imports get the
    // { default: url } form; named/mixed imports bind every local name to
    // the url (a harmless fallback for a pathological shape). `stub` from
    // astParse hardcodes `{}` as the value, so it is not reusable here.
    if ('assetUrl' in result && typeof result.assetUrl === 'string') {
      const assetUrl = result.assetUrl
      const decls = localNames
        .map(
          name =>
            `${name} = ${type === 'namespace' ? `{ default: '${assetUrl}' }` : `'${assetUrl}'`}`,
        )
        .join(', ')
      const replacement = decls ? `const ${decls};` : ''
      processedCode = processedCode.slice(0, start) + replacement + processedCode.slice(end)
      recordEdit(start, end, replacement)
      continue
    }

    const url = 'url' in result && result.url
    if (!url) {
      continue
    }

    // Use AST position for direct replacement - no regex needed.
    // The range includes the original semicolon, so add our own.
    const newImportStatement = `import ${imported} from '${url}';`
    processedCode = processedCode.slice(0, start) + newImportStatement + processedCode.slice(end)
    recordEdit(start, end, newImportStatement)
  }

  return { code: processedCode, edits }
}

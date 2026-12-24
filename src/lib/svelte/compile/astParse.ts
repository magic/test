/**
 * AST parsing utilities for the Svelte compile pipeline.
 *
 * Decomposition (2026-12): this file is the barrel preserving the original
 * public API; the implementations live in submodules:
 *   - astParse/cache.ts   — parse caches, rune/compiled detection, parseFile
 *   - astParse/exports.ts — export extraction, re-export helpers
 *   - astParse/imports.ts — import extraction (async + sync forms)
 */

export type { FileInfo } from './astParse/cache.js'
export {
  clearAstCache,
  extractScriptFromSvelte,
  parseFile,
  hasSvelteRunes,
  isSvelteCompiled,
} from './astParse/cache.js'
export type { SvelteReexportInfo } from './astParse/exports.js'
export {
  getOriginal,
  getDeclarationNames,
  extractPatternNames,
  extractExports,
  getSvelteReexports,
  hasSvelteReexports,
  getExportStarTargets,
  hasExportStar,
  getExportNamedTargets,
} from './astParse/exports.js'
export type { SimpleImport } from './astParse/imports.js'
export {
  extractImports,
  extractImportedNamesFromCode,
  extractPureNamedImportsFromCode,
  extractImportsSync,
} from './astParse/imports.js'

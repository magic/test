/**
 * Import extraction over the oxc AST — extracted from
 * src/lib/svelte/compile/astParse.ts.
 */
import type { FileInfo } from './cache.js';
export declare const extractImports: (fileInfo: FileInfo) => Array<{
    type: 'static' | 'dynamic' | 'sideEffect' | 'namespace';
    source: string;
    specifiers: string[];
    originalText?: string;
}>;
/**
 * Return the IMPORTED names referenced by a static import from `spec`.
 * For `import { A, B as X } from 'spec'` → ['A','B'] (the source-package export
 * names, not the local aliases). Default import → 'default'; namespace → '*'.
 * This is what must be looked up in the source package's export graph.
 */
export declare const extractImportedNamesFromCode: (code: string, spec: string) => string[];
/**
 * Return the imported names of a static import from `spec` ONLY when the import
 * is a pure named import (every specifier is an `ImportSpecifier`); otherwise
 * return null. Pure-named is the only shape that can be safely rewritten to
 * per-export file imports (a default/namespace/side-effect import may touch any
 * export, so it must fall back to loading the whole module).
 */
export declare const extractPureNamedImportsFromCode: (code: string, spec: string) => string[] | null;
export type SimpleImport = {
    specifiers: string;
    stub: string;
    source: string;
    originalText: string;
    type: 'static' | 'namespace' | 'sideEffect';
    start: number;
    end: number;
    localNames: string[];
};
/**
 * Synchronously extract imports from code string.
 * Used by processImports for fast, regex-free import extraction.
 */
export declare const extractImportsSync: (code: string) => SimpleImport[];

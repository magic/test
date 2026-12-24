/**
 * Export-graph analysis over the oxc AST — extracted from
 * src/lib/svelte/compile/astParse.ts.
 */
import type { Node as AstNode } from 'oxc-parser';
import type { ExportInfo } from '../types.js';
import type { FileInfo } from './cache.js';
export declare const getOriginal: (node: AstNode, code: string) => string;
export declare const getDeclarationNames: (decl: AstNode) => string[];
export declare const extractPatternNames: (pattern: AstNode, _code: string) => string[];
export declare const extractExports: (fileInfo: FileInfo) => ExportInfo[];
export type SvelteReexportInfo = {
    source: string;
    originalText: string;
};
/**
 * Check if code re-exports from .svelte files.
 * Replaces: SVELTE_REEXPORT_REGEX and SVELTE_DEFAULT_REEXPORT_REGEX
 */
export declare const getSvelteReexports: (code: string) => SvelteReexportInfo[];
/**
 * Check if code has Svelte re-exports.
 * Replaces: SVELTE_REEXPORT_REGEX.test(content) || SVELTE_DEFAULT_REEXPORT_REGEX.test(content)
 */
export declare const hasSvelteReexports: (code: string) => boolean;
/**
 * Get all export * from targets.
 * Replaces: EXPORT_STAR_REGEX
 */
export declare const getExportStarTargets: (code: string) => string[];
/**
 * Check if code has export * from statements.
 * Replaces: EXPORT_STAR_REGEX.test(content)
 */
export declare const hasExportStar: (code: string) => boolean;
/**
 * Get all export { x } from targets (named re-exports).
 * Replaces: EXPORT_NAMED_REGEX
 */
export declare const getExportNamedTargets: (code: string) => string[];

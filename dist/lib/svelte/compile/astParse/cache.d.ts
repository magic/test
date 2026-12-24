/**
 * Parse + analysis caches for the Svelte compile pipeline — extracted from
 * src/lib/svelte/compile/astParse.ts.
 *
 * One parse per unique code: analyzeCodeSync walks the oxc AST once and
 * derives hasRunes/isCompiled; the LRUs (keyed by content hash / path+hash)
 * make repeated analyses free. SVELTE_RUNE_NAMES lives here because
 * analyzeCodeSync is its only consumer at analysis time; the public rune
 * predicates (hasSvelteRunes/isSvelteCompiled) wrap the cached analysis.
 */
import type { Program } from 'oxc-parser';
export type FileInfo = {
    code: string;
    ast: Program;
    filePath: string;
    hasRunes?: boolean;
    isCompiled?: boolean;
};
export declare const clearAstCache: () => void;
export declare const extractScriptFromSvelte: (source: string) => Promise<string>;
export declare const parseFile: (code: string, filePath: string) => Promise<FileInfo>;
/**
 * Check if code contains Svelte 5 runes using AST parsing.
 * Returns false for already-compiled output (which also has rune calls).
 * Uses cached analysis for efficiency.
 */
export declare const hasSvelteRunes: (code: string) => boolean;
/**
 * Check if code is compiled Svelte output (has import * as $ from 'svelte/internal/')
 * Uses cached analysis for efficiency.
 */
export declare const isSvelteCompiled: (code: string) => boolean;

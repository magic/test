/**
 * Source line index + script source loading for V8→Istanbul conversion.
 * Extracted from src/lib/coverage/convert.ts.
 */
import type { RawSourceMap } from '../types.js';
import { type DecodedMap } from '../sourcemap.js';
/** one line of a source file with absolute offsets */
export interface CovLine {
    line: number;
    start: number;
    end: number;
    count: number;
    ignore: boolean;
}
/** a source file with its line index */
export declare class CovSource {
    lines: CovLine[];
    eof: number;
    constructor(raw: string);
    private buildLines;
    /**
     * Parses the block-comment ignore tokens (the c8 / v8 / node:coverage
     * "ignore next [n]" and "ignore start" / "ignore stop" forms, see the
     * regexes below).
     */
    private parseIgnore;
    /**
     * Returns the lines that overlap the [startCol, endCol] offset range.
     * Columns are absolute offsets within the file.
     */
    sliceRange(startCol: number, endCol: number): CovLine[];
    /** absolute offset for a 1-based line and relative column */
    relativeToOffset(line: number, relCol: number): number;
}
/**
 * Context for one generated script: the original source(s) it maps to plus
 * the decoded source map (null when the script has no source map).
 */
export interface SourceEntry {
    /** the resolved absolute original path */
    path: string;
    covSource: CovSource;
}
export interface ScriptSources {
    /**
     * original sources, keyed by the raw source entry from the map (or by the
     * generated path when there is no map). v8-to-istanbul resolves the path
     * only for reporting; the lookup key stays the raw entry.
     */
    originals: Map<string, SourceEntry>;
    /** the generated (transpiled) source, used to translate offsets to lines */
    transpiled: CovSource;
    /** decoded source map, or null when the script has no source map */
    map: DecodedMap | null;
    /**
     * true when the report for this script shows GENERATED-code line numbers:
     * the executed content provably differs from the file on disk (V8's line
     * structure vs the disk file's) and no source map bridges them. The text
     * report marks those files with a `?` suffix (.plans/COMPONENTS.md, P5).
     */
    generatedOnly: boolean;
}
/**
 * Fallback used whenever the script has no readable original source: treat the
 * generated source as the original. Kept as a single helper so the three
 * fallback branches in loadScriptSources stay in lockstep.
 */
export declare const fallbackScriptSources: (generatedPath: string, transpiled: CovSource, generatedOnly: boolean) => ScriptSources;
/** number of lines in a source string (trailing newline counted as a line end) */
export declare const countLines: (source: string) => number;
export declare const resolveSourcePath: (raw: RawSourceMap | null, sourcePath: string, generatedPath: string) => string;
export declare const loadScriptSources: (generatedPath: string, rawMap: RawSourceMap | null, readSource: (p: string) => Promise<string | null>, transpiledRaw: string | null) => Promise<ScriptSources | null>;

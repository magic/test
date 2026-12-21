/**
 * Keep a svelte component's source map valid across code rewrites (P5 of
 * .plans/COMPONENTS.md).
 *
 * The svelte compiler emits a source map for its generated code, but the
 * compile pipeline rewrites that code before it is written: processImports
 * replaces import statements (relative/alias/svelte-only specifiers become
 * cache temp-file URLs, svelte-only packages become stub consts, CSS/asset
 * imports are dropped) and transformForNode renames `_unknown_` to the
 * component name. Every rewrite shifts the offsets of everything after it —
 * the map's generated positions no longer describe the file on disk, so V8
 * coverage remaps through it land PAST the original file's end (the report
 * showed uncovered "lines" beyond the source file's length, making gap
 * targeting guesswork).
 *
 * `adjustSourceMap` translates every mapping's generated position from one
 * version of the code to the next, given the list of edits (positions in the
 * BEFORE code). Positions inside a rewritten range are dropped (that generated
 * text no longer exists); everything else shifts by the accumulated length
 * delta. The source side of every mapping is untouched.
 *
 * Returns the adjusted map as JSON — or the input unchanged when there is
 * nothing to adjust (no map, no edits, undecodable mappings).
 */
/** One rewrite of `code`: replace [start, end) with `text`. */
export interface CodeEdit {
    start: number;
    end: number;
    text: string;
}
export declare const adjustSourceMap: (mapJson: string | undefined, before: string, after: string, edits: CodeEdit[]) => string | undefined;

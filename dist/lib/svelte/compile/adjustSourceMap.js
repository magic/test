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
import is from '@magic/types';
import { decodeSourceMap } from '../../coverage/sourcemap.js';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const encodeVLQ = (value) => {
    let vlq = value < 0 ? ((-value << 1) | 1) >>> 0 : (value << 1) >>> 0;
    let out = '';
    for (;;) {
        let digit = vlq & 31;
        vlq >>>= 5;
        if (vlq > 0) {
            digit |= 32;
        }
        out += B64[digit] ?? '';
        if (vlq === 0) {
            break;
        }
    }
    return out;
};
/** absolute offsets where each line starts (line 0 starts at 0) */
const lineStarts = (code) => {
    const starts = [0];
    for (let i = 0; i < code.length; i++) {
        if (code.charCodeAt(i) === 10 /* \n */) {
            starts.push(i + 1);
        }
    }
    return starts;
};
/** index of the line containing `offset` (binary search over line starts) */
const lineIndexOf = (starts, offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= offset) {
            lo = mid;
        }
        else {
            hi = mid - 1;
        }
    }
    return lo;
};
export const adjustSourceMap = (mapJson, before, after, edits) => {
    if (!mapJson) {
        return undefined;
    }
    let raw;
    try {
        raw = JSON.parse(mapJson);
    }
    catch {
        return mapJson;
    }
    if (!raw || !is.str(raw.mappings) || raw.mappings.length === 0) {
        return mapJson;
    }
    // Only edits that actually change the code matter; a no-op "edit" would
    // otherwise drop the segments mapping into its range.
    const clean = [];
    let lastEnd = -1;
    const sorted = [...edits]
        .filter(e => e.start >= 0 &&
        e.end > e.start &&
        e.end <= before.length &&
        e.text !== before.slice(e.start, e.end))
        .sort((a, b) => a.start - b.start || a.end - b.end);
    for (const e of sorted) {
        if (e.start >= lastEnd) {
            clean.push(e);
            lastEnd = e.end;
        }
    }
    if (clean.length === 0) {
        return mapJson;
    }
    const decoded = decodeSourceMap(raw);
    if (!decoded || !decoded.perLine) {
        return mapJson;
    }
    const beforeStarts = lineStarts(before);
    const afterStarts = lineStarts(after);
    // new generated line -> segments [genCol, srcIdx, origLine0, origCol, nameIdx?]
    const perNewLine = new Map();
    let maxNewLine = 0;
    for (let genLine0 = 0; genLine0 < decoded.perLine.length; genLine0++) {
        const segs = decoded.perLine[genLine0];
        if (!segs || segs.length === 0) {
            continue;
        }
        const lineStart = beforeStarts[genLine0];
        if (lineStart === undefined) {
            continue;
        }
        for (const seg of segs) {
            const [genCol, srcIdx, origLine0, origCol, nameIdx] = seg;
            const abs = lineStart + genCol;
            if (abs > before.length) {
                continue;
            }
            // Accumulated delta from the edits before `abs`; an edit that swallows
            // `abs` (strictly inside its range) drops the segment.
            let delta = 0;
            let dropped = false;
            for (const e of clean) {
                if (e.end <= abs) {
                    delta += e.text.length - (e.end - e.start);
                    continue;
                }
                if (e.start < abs) {
                    dropped = true;
                }
                break;
            }
            if (dropped) {
                continue;
            }
            const newAbs = abs + delta;
            if (newAbs > after.length) {
                continue;
            }
            const newLine = lineIndexOf(afterStarts, newAbs);
            const newCol = newAbs - afterStarts[newLine];
            let arr = perNewLine.get(newLine);
            if (!arr) {
                arr = [];
                perNewLine.set(newLine, arr);
            }
            arr.push([newCol, srcIdx, origLine0, origCol, nameIdx]);
            if (newLine > maxNewLine) {
                maxNewLine = newLine;
            }
        }
    }
    // Re-encode the mappings (VLQ deltas against the running state, exactly
    // like the decoder in coverage/sourcemap.ts expects).
    let srcIdx = 0;
    let origLine = 0;
    let origCol = 0;
    let nameIdx = 0;
    const parts = [];
    for (let gl = 0; gl <= maxNewLine; gl++) {
        const segs = perNewLine.get(gl);
        if (!segs || segs.length === 0) {
            parts.push('');
            continue;
        }
        segs.sort((a, b) => a[0] - b[0]);
        let prevGenCol = 0;
        const lineParts = [];
        for (const [genCol, s, ol, oc, ni] of segs) {
            let str = encodeVLQ(genCol - prevGenCol);
            prevGenCol = genCol;
            str += encodeVLQ(s - srcIdx);
            srcIdx = s;
            str += encodeVLQ(ol - origLine);
            origLine = ol;
            str += encodeVLQ(oc - origCol);
            origCol = oc;
            if (ni !== undefined) {
                str += encodeVLQ(ni - nameIdx);
                nameIdx = ni;
            }
            lineParts.push(str);
        }
        parts.push(lineParts.join(','));
    }
    return JSON.stringify({ ...raw, mappings: parts.join(';') });
};
//# sourceMappingURL=adjustSourceMap.js.map
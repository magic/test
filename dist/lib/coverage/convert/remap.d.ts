/**
 * V8 range → original-source offset remapping through the source map.
 * Extracted from src/lib/coverage/convert.ts.
 */
import type { ScriptSources } from './source.js';
/**
 * Converts one V8 range (in generated offsets) to original-source offsets.
 * Returns null when the range cannot be mapped. `path` is the key into
 * `script.originals` (the raw source entry, or the generated path).
 */
export declare const remapRange: (script: ScriptSources, range: {
    startOffset: number;
    endOffset: number;
}) => {
    path: string;
    start: number;
    end: number;
} | null;

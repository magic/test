import type { Window } from 'happy-dom';
import type { ImageInstance } from './types.js';
export declare const parsePngDimensions: (dataUrl: string) => {
    width: number;
    height: number;
};
type PendingDecode = {
    start: number;
    label: string;
};
/** @internal testable accessor — the live pending-decode list (shared slot) */
export declare const getPendingImageDecodes: () => PendingDecode[];
/**
 * One-line description of in-flight native image decodes, for timeout
 * diagnostics. Empty string when nothing is pending.
 */
export declare const describePendingImageDecodes: () => string;
export declare const createImagePolyfill: (win: Window) => new () => ImageInstance;
export {};

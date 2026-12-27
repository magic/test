/**
 * Tiny runtime type guards for `unknown` values.
 *
 * Pure and dependency-free (no `node:` imports), so modules that are served
 * to the browser (the browser runtime, the filter) can use them too. Prefer
 * these over `as` casts: they NARROW, so the value after the guard is
 * actually typed instead of merely claimed to be.
 */
/** A non-array, non-null object: `Record<string, unknown>`. */
export declare const isObj: (v: unknown) => v is Record<string, unknown>;
/** An array of `unknown` (narrows what `Array.isArray` leaves as `any[]`). */
export declare const isArr: (v: unknown) => v is unknown[];
/** A callable of any arity (the sound replacement for the `Function` type). */
export declare const isFn: (v: unknown) => v is (...args: unknown[]) => unknown;

/**
 * Tiny runtime type guards for `unknown` values.
 *
 * Pure and dependency-free (no `node:` imports), so modules that are served
 * to the browser (the browser runtime, the filter) can use them too. Prefer
 * these over `as` casts: they NARROW, so the value after the guard is
 * actually typed instead of merely claimed to be.
 */
/** A non-array, non-null object: `Record<string, unknown>`. */
export const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** An array of `unknown` (narrows what `Array.isArray` leaves as `any[]`). */
export const isArr = (v) => Array.isArray(v);
/** A callable of any arity (the sound replacement for the `Function` type). */
export const isFn = (v) => typeof v === 'function';
//# sourceMappingURL=guards.js.map
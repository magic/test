import type { LoadHookSync, ResolveHookSync } from 'node:module';
/**
 * The synchronous resolve hook. CommonJS `require()` resolution also passes
 * through here (the async loader never saw it): the custom transformations
 * below are ESM semantics, so CJS contexts (the `require` condition without
 * `import`) go straight to the default resolver — Node's native behavior,
 * including type stripping for require('./x.ts').
 */
export declare const resolve: ResolveHookSync;
/**
 * The synchronous load hook. CommonJS files (format 'commonjs') keep Node's
 * native loading: the transformations below target ESM sources.
 */
export declare const load: LoadHookSync;

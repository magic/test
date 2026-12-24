/**
 * The synchronous load hook — extracted from src/bin/lib/tsLoader.ts.
 *
 * Per-extension load strategies:
 *   - http(s) URLs → bridge fetches source
 *   - self-hosting hack (/magic/util/test/src/) → .js→.ts swap
 *   - .svelte.ts → resolveDollarLibImports + stripTypes + svelte compileModule
 *   - .svelte.js → serve verbatim from cache; otherwise same pipeline
 *   - .ts → resolveDollarLibImports + stripTypes
 *   - .mjs → TypeScript detection + stripTypes
 *   - .css → empty module
 */
import type { LoadFnOutput, LoadHookContext } from 'node:module';
export declare const resolveDollarLibImportsSync: (code: string, filePath: string) => string;
export declare const loadSync: (url: string, context: LoadHookContext, nextLoad: (url: string, context?: Partial<LoadHookContext>) => LoadFnOutput) => LoadFnOutput;

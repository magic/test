/**
 * The synchronous resolve hook — extracted from src/bin/lib/tsLoader.ts.
 *
 * Every resolution strategy lives here as an ordered chain (mirroring the
 * original if-chain precedence):
 *   1. virtual: scheme → empty module
 *   2. absolute http(s) URL → bridge-materialized local file
 *   3. Vite query imports (?worker&url etc.) → stub modules
 *   4. svelte browser-target (single client runtime)
 *   5. remote-URL parents → bridge-materialized absolute specifiers
 *   6. $app/* shims + $app/env/{private,public} synthesis
 *   7. bare specifiers from CACHE_DIR parents → real node_modules entries
 *   8. relative specifiers from CACHE_DIR parents → source-tree mirror
 *   9. .js → .ts conversions (file:// URLs and plain)
 *  10. vite aliases / tsconfig paths
 *  11. .svelte → compile via bridge
 *  12. .svelte.js with runes → compile via bridge
 *  13. unscoped svelte-only packages (P1)
 *  14. scoped packages (@scope/pkg exports maps)
 *  15. extensionless relative → .svelte/.svelte.ts/.svelte.js/.ts/.js
 *  16. explicit .ts imports
 *  17. # import-map specifiers (nearest package.json)
 */
import type { ResolveFnOutput, ResolveHookContext } from 'node:module';
export declare const bridgeRemoteModule: (remoteUrl: string) => string;
export declare const compileSvelteFileSync: (filePath: string) => string | undefined;
export declare const compileSvelteJsSync: (resolvedPath: string, source: string) => string;
export declare const returnFileUrlSync: (filePath: string) => {
    url: string;
    shortCircuit: boolean;
};
export declare const handleVirtualModuleSync: () => {
    url: string;
    shortCircuit: boolean;
};
/**
 * Resolve a package's `svelte`-condition target to an importable URL. Raw
 * .svelte sources must be compiled first (the load hook has no handler for
 * .svelte URLs). Plain JS/TS entries — the svelte-easy-crop barrel shape
 * (`svelte` -> index.js -> imports .svelte) — are returned as-is: Node
 * loads them natively and their inner .svelte/.svelte.js imports go through
 * the resolve+load hooks below. Compiling a plain JS barrel as a Svelte
 * component would turn its source code into template text.
 */
export declare const svelteTargetToImportUrlSync: (sveltePath: string) => string | undefined;
export declare const resolveSync: (specifier: string, context: ResolveHookContext, nextResolve: (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput) => ResolveFnOutput;

/**
 * Vite-style query imports (?worker&url, ?worker, ?url, ?raw, ?inline).
 * Extracted from src/bin/lib/tsLoader.ts.
 *
 * Vite rewrites these specifiers at build time; Node has no equivalent, so
 * without handling, `import url from 'x.mjs?worker&url'` resolves to the REAL
 * file and evaluates it as an ordinary module — a worker script needs `self`
 * (crashes outside a DOM context) and exports no default (the import silently
 * becomes `undefined`). We serve a deterministic stub instead, matching Vite
 * semantics:
 *   ?worker&url / ?url  → default export: the URL string of the real file
 *   ?worker             → default export: a Worker factory that fails fast
 *   ?raw / ?inline      → default export: the file contents as a string
 * Unknown query suffixes fall through to the legacy resolution path (Node
 * tolerates and ignores the query) — no behavior change for other tools' query
 * idioms. Specifiers without `?` are never affected.
 */
import type { ResolveFnOutput, ResolveHookContext } from 'node:module';
export type QueryKind = 'worker-url' | 'worker' | 'url' | 'raw' | 'inline' | null;
type NextResolve = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput;
export declare const resolveQueryImportSync: (specifier: string, context: ResolveHookContext, nextResolve: NextResolve, 
/** Full resolve-hook fallback (resolve.ts resolveSync) — avoids a circular
 *  import by being passed in. Same semantics as the pre-split monolith. */
fallbackResolve?: (specifier: string, context: ResolveHookContext, nextResolve: NextResolve) => ResolveFnOutput) => {
    url: string;
    shortCircuit: boolean;
} | null;
export {};

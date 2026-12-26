/**
 * Module servers for browser mode.
 *
 * Two servers:
 *
 *  - {@link startModuleServer} — thin-slice: serves a fixed set of
 *    already-transpiled module sources plus a runner page. Used by the
 *    original slice demo.
 *
 *  - {@link startFileServer} — real module serving: serves files on demand from
 *    disk under a path-preserving `/@fs<abs>` URL scheme (TypeScript is
 *    transpiled per request), with an inline import map so the browser resolves
 *    bare / scoped / alias specifiers the GraphResolver produced. Relative
 *    imports resolve natively because `/@fs<abs>` preserves directory
 *    structure.
 *
 * Both bind an ephemeral loopback port and return the runner URL.
 */
export interface BrowserModule {
    /** URL path the page imports, e.g. `/m/runtime.js`. */
    path: string;
    /** JavaScript source to serve (already transpiled). */
    source: string;
}
export interface ModuleServer {
    /** Origin URL of the runner page (e.g. `http://127.0.0.1:PORT/`). */
    url: string;
    close: () => Promise<void>;
}
/** Start the thin-slice module server (fixed pre-transpiled sources). */
export declare const startModuleServer: (modules: BrowserModule[]) => Promise<ModuleServer>;
export interface FileServerOptions {
    /** Bare / scoped / alias specifier → `/@fs/` URL (from the GraphResolver). */
    importMap: Record<string, string>;
    /** `/@fs/` URL of the browser runtime module. */
    runtimeUrl: string;
    /** `/@fs/` URL of the `browserOnly` filter module. */
    filterUrl: string;
    /** `/@fs/` URL of the entry test module. */
    entryUrl: string;
    /**
     * Context handed to `runPage` (pkg/parent/timeout): the runner mirrors the
     * node runner's suite naming, which the browser cannot derive from the
     * collection alone (the file key lives on the node side).
     */
    context?: Record<string, unknown>;
}
/**
 * Start the real-module file server.
 *
 * Serves the runner page at `/` and any `/@fs<abs>` path by reading the file
 * from disk, transpiling TypeScript to ESM on the fly, and serving it as a
 * JavaScript module.
 */
export declare const startFileServer: (options: FileServerOptions) => Promise<ModuleServer>;

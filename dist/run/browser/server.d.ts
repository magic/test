import type { RawSourceMap } from '../../lib/coverage/types.js';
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
/**
 * One file served by {@link startFileServer}, recorded for the coverage
 * pipeline: the browser's V8 coverage carries the SERVED url
 * (`http://host/@fs<abs>.js`); this maps it back to the file on disk plus the
 * source map + line structure needed to remap coverage onto the original.
 */
export interface ServedTranspilation {
    /** the requested absolute path (decoded from `/@fs<...>`) */
    requested: string;
    /** the file on disk actually served (the .js→.ts fallback resolved) */
    resolved: string;
    /** inline source map (TS only), null for plain JS or a missing map */
    map: RawSourceMap | null;
    /** per-line lengths of the served code (V8 source-map-cache format) */
    lineLengths: number[];
}
/** A running file server: plus the record of everything it served. */
export interface FileServer extends ModuleServer {
    served: Map<string, ServedTranspilation>;
}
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
 * from disk, transpiling TypeScript to ESM on the fly (WITH an inline source
 * map — the coverage pipeline remaps browser V8 ranges through it), and
 * serving it as a JavaScript module. Every served file is recorded in
 * `server.served`, keyed by the requested absolute path.
 */
export declare const startFileServer: (options: FileServerOptions) => Promise<FileServer>;

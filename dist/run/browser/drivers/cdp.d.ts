import type { V8ScriptCoverage } from '../../../lib/coverage/types.js';
/**
 * CDP driver — the only driver (Chrome/Chromium/Edge all speak CDP).
 *
 * Launches a headless Chromium-family browser with `--remote-debugging-port=0`
 * (OS-assigned port, read back from the `DevToolsActivePort` file in a temp
 * user-data-dir), connects over the Node global `WebSocket`, and drives pages
 * via the flattened-target CDP session model:
 *
 *   Target.createTarget → Target.attachToTarget (flatten) → Runtime.evaluate
 *
 * No puppeteer, no CDP client library — just the protocol over a WebSocket, so
 * the framework stays dependency-light.
 *
 * Validated end-to-end on headless Chromium before this module was written
 * (see the CDP spike that confirmed launch → connect → evaluate works).
 */
export interface CdpPageEvent {
    type: 'console' | 'exception' | 'error';
    text: string;
}
export interface CdpPage {
    /** Evaluate an expression in the page; resolves to its JSON value. */
    evaluate<T>(expr: string): Promise<T>;
    /** Subscribe to console / exception / log events (for failure dumps). */
    onEvent(cb: (e: CdpPageEvent) => void): void;
    /**
     * V8 precise coverage for every script compiled in this page since
     * navigation (only when the page was created with `coverage: true`).
     * The shape is V8's own — the same V8ScriptCoverage the node pipeline
     * consumes from NODE_V8_COVERAGE.
     */
    takeCoverage(): Promise<V8ScriptCoverage[]>;
    close(): Promise<void>;
}
export interface CdpDriver {
    launch(): Promise<void>;
    newPage(url: string, options?: NewPageOptions): Promise<CdpPage>;
    close(): Promise<void>;
}
export interface CdpDriverOptions {
    /** Browser executable; defaults to discovery via resolveBrowser. */
    executable?: string;
    /** Extra flags (e.g. `--use-angle=swiftshader` on GPU-less machines). */
    args?: string[];
    /** Launch without `--headless` (debugging). */
    headed?: boolean;
}
export interface NewPageOptions {
    /**
     * Collect V8 precise coverage for the page. The target is created on
     * `about:blank` and the profiler started BEFORE navigating, so every module
     * script the page loads is compiled under the profiler (scripts compiled
     * before `startPreciseCoverage` are not covered).
     */
    coverage?: boolean;
}
/** Launch a headless Chromium-family browser and expose CDP pages. */
export declare const createCdpDriver: (options?: CdpDriverOptions) => CdpDriver;

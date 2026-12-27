import type { BrowserRunOutcome, BrowserRunOptions } from './runner.js';
/**
 * Run the browser phase in a dedicated worker thread (browserWorker.ts).
 *
 * The browser phase runs CONCURRENTLY with the node suites (see run.ts):
 * the worker's globalThis is isolated from the main thread's happy-dom
 * installs AND from the CDP driver's pristine-global swap — see
 * browserWorker.ts for the full reasoning.
 *
 * Never rejects: worker deaths and harness errors come back as
 * `outcome.error`, exactly like runBrowserFiles' own contract, so run()
 * folds them into the exit code the same way.
 */
export declare const runBrowserFilesInWorker: (fileKeys: string[], options?: BrowserRunOptions) => Promise<BrowserRunOutcome>;

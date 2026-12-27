import type { Test } from '@magic/test'

import { runBrowserFilesInWorker } from '#src/run/browser/workerRunner.js'

// Worker plumbing for the parallel browser phase (run.ts ->
// runBrowserFilesInWorker -> browserWorker.js -> runBrowserFiles).
//
// The empty-fileKeys round-trip needs NO browser: runBrowserFiles returns
// early, but the worker thread still boots the full runner graph, receives
// the structured-cloned workerData, and posts the outcome back - so this
// guards spawn, clone and exit handling without launching Chromium. The
// end-to-end browser path itself is covered by test/run/browserLive*.ts.
export default [
  {
    fn: async () => await runBrowserFilesInWorker([]),
    expect: (o: { suites: unknown[]; results: unknown[]; skipped: boolean; error?: string }) =>
      Array.isArray(o.suites) &&
      o.suites.length === 0 &&
      Array.isArray(o.results) &&
      o.results.length === 0 &&
      o.skipped === false &&
      o.error === undefined,
    info: 'browser worker round-trips an empty run (spawn + structured clone + exit)',
  },
] satisfies Test[]

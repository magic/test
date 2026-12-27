import type { BrowserRunOutcome, BrowserRunOptions } from './runner.js'

import { parentPort, workerData } from 'node:worker_threads'

import { runBrowserFiles } from './runner.js'

/**
 * Worker entry for the browser phase (spawned by workerRunner.ts).
 *
 * WHY a worker thread and not the main thread: the CDP driver swaps
 * globalThis.Event / WebSocket / queueMicrotask to the pristine Node values
 * for the browser's lifetime (undici's WebSocket constructs events with the
 * GLOBAL Event and drains through the GLOBAL queueMicrotask — happy-dom's
 * replacements break both). The main thread runs happy-dom-based suites that
 * install their own globals over globalThis at any moment, so an in-process
 * browser phase and the node suites would fight over the same globals in
 * BOTH directions. A worker thread has its own globalThis: it is never
 * polluted by happy-dom, and the pristine swap never leaks into the node
 * suites.
 *
 * The outcome is plain data (results are normalized from page JSON), so it
 * survives the structured clone on postMessage. runBrowserFiles never
 * rejects by contract; the catch is a belt-and-braces guard so a harness
 * bug still comes back as outcome.error instead of a dead worker.
 */
const main = async (): Promise<void> => {
  const { fileKeys, options } = workerData as {
    fileKeys: string[]
    options?: BrowserRunOptions
  }

  let outcome: BrowserRunOutcome
  try {
    outcome = await runBrowserFiles(fileKeys, options ?? {})
  } catch (e) {
    outcome = {
      suites: [],
      results: [],
      skipped: false,
      error: e instanceof Error ? e.message : String(e),
    }
  }

  parentPort?.postMessage({ outcome })
}

main()

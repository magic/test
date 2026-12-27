import type { BrowserRunOutcome, BrowserRunOptions } from './runner.js'

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

/**
 * Locate the worker entry (browserWorker.js). Both layouts are probed
 * relative to THIS module's URL (same pattern as runner.ts's
 * resolveModulePath): the published dist layout has the entry colocated,
 * the in-repo source layout (this module loaded from src/ via the TS loader)
 * has it under dist/. The entry must be JS: worker threads do NOT inherit
 * the main thread's TS loader hooks (registration is per-thread), and Node
 * cannot resolve .js -> .ts specifiers on its own.
 */
const resolveWorkerUrl = (): URL => {
  const candidates = [
    new URL('./browserWorker.js', import.meta.url),
    new URL('../../../dist/run/browser/browserWorker.js', import.meta.url),
  ]
  for (const url of candidates) {
    if (fs.existsSync(fileURLToPath(url))) {
      return url
    }
  }
  throw new Error(
    `browser worker entry not found (looked at ${candidates.map(u => fileURLToPath(u)).join(', ')}) - run \`npm run build\` first`,
  )
}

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
export const runBrowserFilesInWorker = (
  fileKeys: string[],
  options: BrowserRunOptions = {},
): Promise<BrowserRunOutcome> =>
  new Promise<BrowserRunOutcome>(resolve => {
    let settled = false
    const done = (outcome: BrowserRunOutcome): void => {
      if (settled) {
        return
      }
      settled = true
      resolve(outcome)
    }

    let worker: Worker
    try {
      worker = new Worker(resolveWorkerUrl(), {
        workerData: { fileKeys, options },
      })
    } catch (e) {
      done({
        suites: [],
        results: [],
        skipped: false,
        error: e instanceof Error ? e.message : String(e),
      })
      return
    }

    worker.on('message', (msg: { outcome?: BrowserRunOutcome }) => {
      if (msg && msg.outcome) {
        done(msg.outcome)
      }
    })

    worker.on('error', err => {
      done({
        suites: [],
        results: [],
        skipped: false,
        error: err instanceof Error ? err.message : String(err),
      })
    })

    // Treat exit without a prior outcome message as a failure (same rule as
    // the isolation workers): a worker death must never leave the run waiting
    // for a browser phase that will never post.
    worker.on('exit', code => {
      if (!settled) {
        done({
          suites: [],
          results: [],
          skipped: false,
          error: `browser worker exited with code ${code} without posting an outcome`,
        })
      }
    })
  })

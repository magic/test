/**
 * Micro: worker pool round-trips (OPEN_ISSUES.md §1, PERF.md §4.3
 * "worker-roundtrip.mjs: pool spawn→test→result; batch vs single; thread
 * count per run").
 *
 * Measures the isolation worker path end-to-end (spawn → import test file →
 * run test → post result → terminate) for:
 *   single — one test per worker (executeInWorker)
 *   batch  — N tests in one worker (executeBatchInWorker), amortized per test
 *
 * The fixture test file is a trivial .mjs (no svelte, no DOM) so the numbers
 * are dominated by thread spawn + module import, which is exactly the churn
 * cost §2.3 of PERF.md targets.
 */
import fs from '@magic/fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { bench, repoRoot, rmrf, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('worker-roundtrip')
await fs.mkdir(cacheDir, { recursive: true })

// Trivial test file: default export array of tests.
const fixture = path.join(cacheDir, 'trivial.ts')
await fs.writeFile(
  fixture,
  `export default [
  { fn: () => 1, expect: 1, info: 't1' },
  { fn: () => 2, expect: 2, info: 't2' },
  { fn: () => 3, expect: 3, info: 't3' },
  { fn: () => 4, expect: 4, info: 't4' },
]
`,
)

const testFileUrl = pathToFileURL(fixture).href
const { isolation } = await import(path.join(repoRoot, 'dist/run/isolation.js'))
const { drainIsolationWorkers } = await import(
  path.join(repoRoot, 'dist/run/lib/isolation/worker.js')
)

const base = {
  testFileUrl,
  testPkg: '/worker-roundtrip.ts',
  testParent: '',
  testName: 't1',
  timeoutMs: 30_000,
}

// Warm one round-trip (first spawn pays loader registration in the worker).
await isolation.executeInWorker({ ...base, testIndex: 0 })

await bench(
  'worker-roundtrip',
  'single',
  (i) => isolation.executeInWorker({ ...base, testIndex: i % 4, testName: `t${(i % 4) + 1}` }),
  { iters: 10, note: 'executeInWorker: spawn + import + run + result + terminate' },
)

await bench(
  'worker-roundtrip',
  'batch-4',
  () =>
    isolation.executeBatchInWorker({
      ...base,
      testIndices: [0, 1, 2, 3],
      testNames: ['t1', 't2', 't3', 't4'],
    }),
  { iters: 10, note: 'executeBatchInWorker: one worker, 4 tests (per-op = per batch)' },
)

await drainIsolationWorkers()
await rmrf(cacheDir)

// NOTE: thread-count-per-run is measured by scripts/perf/profile.mjs (it
// counts .cpuprofile files / thread ids), not here — this micro measures
// latency, not process topology.

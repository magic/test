/**
 * Micro: test discovery — collect/import the repo's test tree (OPEN_ISSUES.md
 * §1, PERF.md §4.3 "discovery.mjs: collect/import 283 files").
 *
 * collectRecursive walks test/ and imports every test file (that import is
 * the cost: loader hooks + module evaluation). Measures:
 *   walk+import  — full collectRecursive (the real collection phase)
 *   walk-cache   — second call: structure disk cache + module cache warm
 *
 * Runs against the repo's own test/ tree from the repo root (the only tree
 * whose import cost is representative). Cache dir is bench-private, but the
 * walk cache lives in it, so the first call is a true cold walk.
 */
import path from 'node:path'

import { bench, repoRoot, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('discovery')

// The collector imports test files, which need the TS loader registered.
await import(path.join(repoRoot, 'dist/bin/lib/registerLoader.js'))
const { collectRecursive } = await import(path.join(repoRoot, 'dist/bin/lib/readRecursive.js'))

// run() from the repo root so test/ resolves like a real run.
process.chdir(repoRoot)

let result = null
await bench(
  'discovery',
  'collect-cold',
  async () => {
    result = await collectRecursive('')
  },
  { iters: 1, note: 'first call: disk walk cache cold + every test file imported' },
)

await bench(
  'discovery',
  'collect-warm',
  async () => {
    result = await collectRecursive('')
  },
  { iters: 3, note: 'repeat: structure cache + module registry warm' },
)

if (result) {
  process.stdout.write(
    JSON.stringify({
      bench: 'discovery',
      op: 'shape',
      files: Object.keys(result.tests || {}).length,
      errors: (result.errors || []).length,
      note: 'suite keys collected',
    }) + '\n',
  )
}

void cacheDir

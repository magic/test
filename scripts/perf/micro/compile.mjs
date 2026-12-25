import path from 'node:path'

/**
 * Micro: compileSvelteWithWrite hit vs miss (OPEN_ISSUES.md §1, PERF.md §4.3).
 *
 * miss = a fresh .svelte source each iteration (persistent-cache miss →
 * full compile + record); hit = the same source recompiled (cache-hit path:
 * island exists-checks + memo). The hit number is what every repeated mount
 * and the prewarm pay; the miss number is what a cold CI run pays.
 */
import fs from '@magic/fs'

import { bench, repoRoot, rmrf, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('compile')
const { compileSvelteWithWrite } = await import(
  path.join(repoRoot, 'dist/lib/svelte/compile/compileSvelteWithWrite.js')
)

const fixtureDir = path.join(cacheDir, 'fixtures')
await fs.mkdir(fixtureDir, { recursive: true })

// A component with a child import so the hit path exercises the island
// exists-checks (compiledImportsExist), not just the memo.
const childSrc = '<div>child {{n}}</div>\n'
const parentSrc = `<script>\n  import Child from './Child.svelte'\n</script>\n<Child n={1} />\n`

let seq = 0
const mkPair = async () => {
  seq += 1
  const dir = path.join(fixtureDir, `p${seq}`)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'Child.svelte'), childSrc)
  await fs.writeFile(path.join(dir, 'Parent.svelte'), parentSrc)
  return path.join(dir, 'Parent.svelte')
}

await bench(
  'compile',
  'miss-cold',
  async () => {
    const file = await mkPair()
    await compileSvelteWithWrite(file)
  },
  { iters: 15, note: 'fresh source: full compile + child compile + record' },
)

// Warm the same pair once, then measure hits.
const stable = await mkPair()
await compileSvelteWithWrite(stable)
await bench('compile', 'hit-warm', () => compileSvelteWithWrite(stable), {
  iters: 50,
  note: 'cache hit: island exists-checks + memo, no compile',
})

await rmrf(cacheDir)

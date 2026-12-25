/**
 * Micro: isolation snapshot cost vs globalThis size (OPEN_ISSUES.md §1,
 * PERF.md §4.3 "snapshot.mjs: buildSnapshot/deepClone cost vs globalThis
 * size (DOM built vs not)").
 *
 * PERF.md §2.1 found buildSnapshot (deep-clone of globalThis per isolated
 * test/suite) at 5.2% of busy samples, amplified by the eager happy-dom build
 * (huge globalThis). Measures:
 *   bare     — buildSnapshot on a plain node globalThis
 *   dom      — buildSnapshot after initDOM() (happy-dom globals armed)
 *   clone    — deepClone on a representative nested object (the hot inner op)
 *
 * Runs in a child-free process; the DOM arm mutates globalThis for the rest
 * of the process, so bare runs FIRST and dom runs after.
 */
import path from 'node:path'

import { bench, benchSync, repoRoot, useBenchCache } from './_util.mjs'

useBenchCache('snapshot')

const { buildSnapshot, deepClone } = await import(
  path.join(repoRoot, 'dist/run/lib/isolation/snapshot.js')
)

const keyCount = () =>
  Object.getOwnPropertyNames(globalThis).length + Object.getOwnPropertySymbols(globalThis).length

process.stdout.write(
  JSON.stringify({
    bench: 'snapshot',
    op: 'globalthis-keys-bare',
    iters: 1,
    p50: keyCount(),
    note: 'own props+symbols before DOM',
  }) + '\n',
)

await bench('snapshot', 'build-bare', () => buildSnapshot(), {
  iters: 20,
  note: 'buildSnapshot on plain node globalThis',
})

// Arm the DOM (eager build = what the runner does by default).
const { initDOM } = await import(path.join(repoRoot, 'dist/lib/dom/index.js'))
initDOM()

process.stdout.write(
  JSON.stringify({
    bench: 'snapshot',
    op: 'globalthis-keys-dom',
    iters: 1,
    p50: keyCount(),
    note: 'own props+symbols after initDOM',
  }) + '\n',
)

await bench('snapshot', 'build-dom', () => buildSnapshot(), {
  iters: 20,
  note: 'buildSnapshot with happy-dom globals armed',
})

// deepClone on a representative isolated-test payload shape.
const payload = {
  url: 'http://localhost/page',
  params: { id: '42', nested: { deep: { value: 1 } } },
  state: { a: 1, b: [1, 2, 3], c: { d: 'x' } },
  list: Array.from({ length: 50 }, (_, i) => ({ i, s: `s${i}` })),
}
benchSync('snapshot', 'deepClone-payload', () => deepClone(payload), {
  iters: 500,
  note: 'deepClone of a page/state-shaped object',
})

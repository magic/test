/**
 * Micro: coverage pipeline on a fixed fixture (OPEN_ISSUES.md §1, PERF.md
 * §4.3 "coverage-pipeline.mjs: v8read+convert+text on fixed fixture").
 *
 * Fixture: a tiny project run once under NODE_V8_COVERAGE in a child (the
 * only legitimate way to get real coverage-*.json). Then the three pipeline
 * stages are measured separately:
 *   loadCoverage  — read + merge the V8 JSONs (range trees)
 *   full report   — stats.coverage({print:false}): load + filter + convert
 *                   (sourcemap remap) + text render, as one number
 */
import { spawn } from 'node:child_process'
import path from 'node:path'

import fs from '@magic/fs'

import { bench, repoRoot, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('coverage')
const proj = path.join(cacheDir, 'proj')
const srcDir = path.join(proj, 'src')
await fs.mkdir(srcDir, { recursive: true })

await fs.writeFile(
  path.join(srcDir, 'a.mjs'),
  `export const add = (a, b) => a + b
export const sub = (a, b) => {
  return a - b
}
`,
)
await fs.writeFile(
  path.join(srcDir, 'main.mjs'),
  `import { add } from './a.mjs'
let acc = 0
for (let i = 0; i < 50; i++) acc += add(i, 1)
console.log(acc)
`,
)

const coverageDir = path.join(cacheDir, 'v8')
await fs.mkdir(coverageDir, { recursive: true })

// One covered child run to produce the fixture (untimed — this is setup).
await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(srcDir, 'main.mjs')], {
    env: { ...process.env, NODE_V8_COVERAGE: coverageDir },
    stdio: 'ignore',
  })
  child.on('error', reject)
  child.on('close', () => resolve())
})

const { loadCoverage } = await import(path.join(repoRoot, 'dist/lib/coverage/v8read.js'))
const { coverage } = await import(path.join(repoRoot, 'dist/lib/stats/coverage.js'))

const opts = {
  tempDir: coverageDir,
  cwd: proj,
  include: ['src'],
  exclude: [],
  extensions: ['.mjs'],
  all: false,
  color: false,
  maxCols: 100,
  print: false,
}

await bench('coverage', 'loadCoverage', () => loadCoverage(coverageDir), {
  iters: 30,
  note: 'read + merge coverage-*.json (range trees)',
})

await bench('coverage', 'full-report', () => coverage(opts), {
  iters: 15,
  note: 'stats.coverage({print:false}): load + filter + convert + text',
})

await fs.rm(cacheDir, { recursive: true, force: true })

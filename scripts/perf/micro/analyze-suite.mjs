import os from 'node:os'
import path from 'node:path'

/**
 * Micro: analyzeTestHooks + getTestFileImportNames per suite shape
 * (OPEN_ISSUES.md §1, PERF.md §4.3).
 *
 * analyzeSuite runs these per suite level; nested object suites used to
 * re-read/re-parse the same file at every level (OPT 2.2 memo). Measures:
 * - analyzeTestHooks on an array suite, an object suite, a nested suite
 * - getTestFileImportNames cold (read+parse) vs memoized (same file twice)
 */
import fs from '@magic/fs'

import { bench, benchSync, repoRoot, useBenchCache } from './_util.mjs'

useBenchCache('analyze')
const { analyzeTestHooks, getTestFileImportNames } = await import(
  path.join(repoRoot, 'dist/lib/analysis/isolationChecks.js')
)

const hookTest = {
  fn: () => 1,
  before: () => {
    // @ts-expect-error bench
    globalThis.x = 1
  },
  after: () => {
    // @ts-expect-error bench
    delete globalThis.x
  },
}
const plainTest = { fn: () => 1 }

const arraySuite = [plainTest, hookTest, plainTest, plainTest]
const objectSuite = { a: [plainTest, plainTest], b: { c: [hookTest] } }
const nestedSuite = {
  group1: { group2: { group3: [plainTest, hookTest] } },
}

benchSync('analyze-suite', 'array-hooks', () => analyzeTestHooks(arraySuite), {
  iters: 500,
  note: 'flat array suite, 2 of 4 tests hooked',
})
benchSync('analyze-suite', 'object-hooks', () => analyzeTestHooks(objectSuite), {
  iters: 500,
  note: 'object suite, nested arrays',
})
benchSync('analyze-suite', 'nested-deep', () => analyzeTestHooks(nestedSuite), {
  iters: 500,
  note: '3-level nested object suite',
})

// getTestFileImportNames: cold read+parse vs memoized repeat. The memo is
// keyed by (path, mtime), so "cold" needs a FRESH path per iteration — copy
// a real test file (stable size, real imports) to a new temp file each time.
const realFile = path.join(repoRoot, 'test/lib/has.ts')
const coldRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-analyze-cold-'))
let coldSeq = 0
await bench(
  'analyze-suite',
  'import-names-cold',
  async () => {
    coldSeq += 1
    const fresh = path.join(coldRoot, `has-${coldSeq}.ts`)
    await fs.copyFile(realFile, fresh)
    return getTestFileImportNames(fresh)
  },
  {
    iters: 30,
    note: 'fresh path per call: file read + oxc parse (memo cannot hit)',
  },
)
await fs.rm(coldRoot, { recursive: true, force: true })

await bench('analyze-suite', 'import-names-memo', () => getTestFileImportNames(realFile), {
  iters: 200,
  note: 'memo hit (same path+mtime): stat + map lookup',
})

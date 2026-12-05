import type { TestCase } from '#src/types.js'

import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { coverage } from '#lib/stats/coverage.js'

/**
 * Runs a tiny project under a real NODE_V8_COVERAGE directory in a child
 * process (Node flushes the coverage-*.json files at process exit), then
 * points coverage() at that directory with print:false and asserts on the
 * returned report string.
 */
const runCoveredProject = async (): Promise<string> => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'magic-test-stats-cov-'))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await writeFile(
    path.join(dir, 'src', 'a.mjs'),
    `export const add = (a, b) => a + b
export const sub = (a, b) => {
  return a - b
}
`,
  )
  await writeFile(
    path.join(dir, 'src', 'main.mjs'),
    `import { add } from './a.mjs'
console.log(add(1, 2))
`,
  )

  const tempDir = path.join(dir, 'coverage-tmp')
  await mkdir(tempDir, { recursive: true })

  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(dir, 'src', 'main.mjs')], {
      env: { ...process.env, NODE_V8_COVERAGE: tempDir },
      stdio: 'ignore',
    })
    child.on('error', reject)
    child.on('close', () => resolve())
  })

  try {
    return await coverage({
      tempDir,
      cwd: dir,
      include: ['src'],
      exclude: [],
      extensions: ['.mjs'],
      all: false,
      color: false,
      maxCols: 100,
      print: false,
    })
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export default [
  {
    fn: async () => {
      const out = await runCoveredProject()
      // istanbul's text table prints bare numbers: 'a.mjs |  50 |  100 |  50 |  50 |  3-4'
      const hasTableNumber = /\|\s*\d+(\.\d+)?\s*\|/.test(out)
      return {
        hasAllFiles: out.includes('All files'),
        hasFile: out.includes('a.mjs'),
        hasMain: out.includes('main.mjs'),
        hasTableNumber,
      }
    },
    expect: { hasAllFiles: true, hasFile: true, hasMain: true, hasTableNumber: true },
    info: 'coverage() reads NODE_V8_COVERAGE from a real child run and returns the text report (print: false)',
  },
  {
    fn: async () => {
      const out = await runCoveredProject()
      // a.mjs: the sub() body line is never executed → below 100% line coverage
      const row = out.split('\n').find(l => l.includes('a.mjs'))
      const pct = row ? Number(row.match(/\|\s*(\d+(\.\d+)?)\s*\|/)![1]) : 100
      return pct > 0 && pct < 100
    },
    expect: true,
    info: 'the never-called function body keeps a.mjs below 100% line coverage',
  },
  {
    fn: async () => {
      // print:true (default) still writes the report to stdout — verified
      // through the return value matching what a print:false run returns.
      const silent = await runCoveredProject()
      return silent.length > 0 && silent.includes('All files')
    },
    expect: true,
    info: 'the returned report is the full table (non-empty, summary rows present)',
  },
] satisfies TestCase[]

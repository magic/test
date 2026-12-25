/**
 * Micro: cachedTranspileSync hit vs miss (OPEN_ISSUES.md §1, PERF.md §4.3).
 *
 * miss = unique source each iteration (transpile + disk-cache write);
 * hit = identical source (content-addressed cache read). TS7 runs the
 * compiler natively, so the miss cost is process-boundary bound; the hit
 * cost is a hash + file read.
 */
import path from 'node:path'

import { benchSync, repoRoot, useBenchCache } from './_util.mjs'

useBenchCache('transpile')
const { cachedTranspileSync } = await import(
  path.join(repoRoot, 'dist/bin/lib/sync/syncTranspile.js')
)

const sample = `
import type { Thing } from './thing.js'
export const greet = (name: string): string => {
  const values: Record<string, number> = { a: 1, b: 2 }
  return values.a > values.b ? \`bye \${name}\` : \`hi \${name}\`
}
`

let seq = 0
benchSync(
  'transpile',
  'miss-unique',
  () => {
    seq += 1
    // Unique bytes per call defeat the content-addressed cache (realistic:
    // every distinct test file transpiles once per process).
    cachedTranspileSync(`// gen-${seq}-${Math.random()}\n` + sample)
  },
  { iters: 30, note: 'unique source: TS transpile + cache write' },
)

benchSync(
  'transpile',
  'hit-same',
  () => {
    cachedTranspileSync(sample)
  },
  { iters: 200, note: 'identical source: cache hash + read' },
)

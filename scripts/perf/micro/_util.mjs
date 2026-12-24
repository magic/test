/**
 * Shared micro-benchmark utilities (OPEN_ISSUES.md §1, PERF.md §4.3).
 *
 * Every micro prints one JSON line per measured op:
 *   {"bench":name,"op":label,"iters":n,"p50":ms,"p95":ms,"mean":ms,"min":ms,"note":str}
 * so `run-all.mjs` can aggregate and humans can grep. Isolation rules:
 * each micro owns its cache dir under node_modules/.magic-test-bench-* and
 * sets MAGIC_TEST_CACHE_DIR BEFORE importing dist modules (constants.ts
 * resolves it at import time).
 */

import fs from '@magic/fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** Point the runner's caches at a bench-private dir. Call BEFORE importing dist. */
export const useBenchCache = (name) => {
  const dir = path.join(repoRoot, 'node_modules', `.magic-test-bench-${name}`)
  fs.mkdirSync(dir, { recursive: true })
  process.env.MAGIC_TEST_CACHE_DIR = dir
  return dir
}

export const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]
  return {
    p50: +q(0.5).toFixed(3),
    p95: +q(0.95).toFixed(3),
    mean: +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3),
    min: +s[0].toFixed(3),
  }
}

/** Run fn `iters` times, time each call, print one JSON line. */
export const bench = async (name, op, fn, { iters = 20, note = '' } = {}) => {
  // warmup (untimed) so JIT/loader noise does not land in the numbers
  await fn()
  const times = []
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now()
    await fn(i)
    times.push(performance.now() - t0)
  }
  const line = { bench: name, op, iters, ...stats(times), note }
  process.stdout.write(JSON.stringify(line) + '\n')
  return line
}

/** Synchronous variant of bench(). */
export const benchSync = (name, op, fn, { iters = 20, note = '' } = {}) => {
  fn()
  const times = []
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now()
    fn(i)
    times.push(performance.now() - t0)
  }
  const line = { bench: name, op, iters, ...stats(times), note }
  process.stdout.write(JSON.stringify(line) + '\n')
  return line
}

/**
 * Recursive delete via @magic/fs. Uses the PROMISE rm (@magic/fs spreads
 * fso.promises over the default export), NOT callbackless node:fs rm —
 * Node 26.15.1's default-export rm returns undefined without a callback and
 * then crashes in rimraf. rmrf (the @magic/fs helper) additionally guards
 * against paths outside cwd, so bench cleanup uses promise rm directly.
 */
export const rmrf = (dir) => fs.rm(dir, { recursive: true, force: true })

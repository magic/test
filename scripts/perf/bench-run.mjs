#!/usr/bin/env node
/**
 * Whole-suite benchmark runner (OPEN_ISSUES.md §1, PERF.md §4.1).
 *
 *   node scripts/perf/bench-run.mjs run [--mode=p|coverage|single] [--file=PATH]
 *                                       [--runs=N] [--cold] [--force]
 *                                       [--timeout=MS] [--results=PATH]
 *   node scripts/perf/bench-run.mjs compare [--last=N] [--results=PATH]
 *
 * Safety rules enforced here (OPEN_ISSUES.md §2 "Safety rules"):
 *  - benchmarks never share the cache dir with the correctness suite: the
 *    bench owns node_modules/.magic-test-cache-bench (MAGIC_TEST_CACHE_DIR,
 *    which must live inside the project); --cold wipes it between runs.
 *  - runner IPC env (MAGIC_TEST_PATHS / SHARDING / WORKERS / FAILED_ONLY /
 *    TIMING / PHASES / VERBOSE) is stripped from the child so a benchmarked
 *    run can never be shaped by the shell it was launched from.
 *  - load gate: load1 >= cores/4 marks the run contaminated (compare
 *    excludes contaminated runs; --force runs anyway with the flag set).
 *  - every run gets a timeout; on expiry the whole process tree is killed
 *    (detached spawn + kill(-pid)).
 *  - dist freshness: warns when any src file is newer than dist (the runner
 *    executes dist, not src — a stale dist invalidates the measurement).
 *
 * Results append as JSONL to scripts/perf/results.jsonl:
 *   { ts, mode, file, cache, wall, reported, tests, pass, fail, exit,
 *     load1, loadGate, contaminated, timedOut, node, runs }
 * wall/reported in ms. `compare` prints per-group medians + deltas.
 */

import { spawn } from 'node:child_process'
import fs from '@magic/fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BENCH_CACHE_DIR = path.join(repoRoot, 'node_modules', '.magic-test-cache-bench')
const DEFAULT_RESULTS = path.join(repoRoot, 'scripts', 'perf', 'results.jsonl')

// Env vars the CLI/runner use for IPC or output shaping — a benchmarked run
// must see a clean environment, never the launching shell's state.
const STRIP_ENV = [
  'MAGIC_TEST_PATHS',
  'MAGIC_TEST_WORKERS',
  'MAGIC_TEST_FAILED_ONLY',
  'MAGIC_TEST_TIMING',
  'MAGIC_TEST_PHASES',
  'MAGIC_TEST_VERBOSE',
  'MAGIC_TEST_RESULTS_FILE',
  'MAGIC_TEST_DDL',
  'MAGIC_TEST_DDL_FILE',
]
for (const k of Object.keys(process.env)) {
  if (k.startsWith('MAGIC_TEST_SHARDING_')) {
    STRIP_ENV.push(k)
  }
}

const args = process.argv.slice(2)
const cmd = args[0] === 'compare' ? 'compare' : 'run'

const flag = (name, def) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) {
    return def
  }
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}

const parseDurationMs = (s) => {
  const m = /([\d.]+)\s*(ms|s|m\b)/.exec(String(s))
  if (!m) {
    return null
  }
  const v = Number(m[1])
  if (m[2] === 'ms') {
    return v
  }
  if (m[2] === 's') {
    return v * 1000
  }
  return v * 60000
}

const median = (xs) => {
  if (xs.length === 0) {
    return null
  }
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

const load1 = () => os.loadavg()[0] ?? 0
const cores = () => os.availableParallelism()

// @magic/fs's rm is the PROMISE form (it spreads fso.promises over the
// node:fs default export) — the old callback wrapper would never resolve
// under it (the callback argument is ignored), hanging the run.
const rmrf = (dir) => fs.rm(dir, { recursive: true, force: true })

/** Newest mtime under a dir (for the dist-freshness warning). */
const newestMtime = (dir, out = { mtime: 0 }) => {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out.mtime
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      newestMtime(full, out)
    } else if (e.isFile() && (e.name.endsWith('.ts') || e.name.endsWith('.js'))) {
      try {
        const st = fs.statSync(full)
        if (st.mtimeMs > out.mtime) {
          out.mtime = st.mtimeMs
        }
      } catch {
        // gone mid-walk
      }
    }
  }
  return out.mtime
}

const distStale = () => {
  const distT = newestMtime(path.join(repoRoot, 'dist'))
  const srcT = newestMtime(path.join(repoRoot, 'src'))
  return srcT > distT
}

const childArgs = (mode, file) => {
  if (mode === 'coverage') {
    return []
  }
  if (mode === 'single') {
    return ['-p', '-f', file]
  }
  return ['-p']
}

const runOnce = async ({ mode, file, cold, timeoutMs }) => {
  if (cold) {
    await rmrf(BENCH_CACHE_DIR)
  }
  const env = { ...process.env, MAGIC_TEST_CACHE_DIR: BENCH_CACHE_DIR }
  for (const k of STRIP_ENV) {
    delete env[k]
  }
  const argv = [path.join(repoRoot, 'dist', 'bin', 't.js'), ...childArgs(mode, file)]
  const started = Date.now()
  const loadBefore = load1()

  const child = spawn(process.execPath, argv, {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })

  let out = ''
  child.stdout.on('data', (d) => {
    out += String(d)
  })
  child.stderr.on('data', (d) => {
    out += String(d)
  })

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      try {
        child.kill('SIGKILL')
      } catch {
        // already gone
      }
    }
  }, timeoutMs)

  const code = await new Promise((resolve) => child.on('close', (c) => resolve(c)))
  clearTimeout(timer)

  const wall = Date.now() - started
  // The FINAL summary is the LAST "Ran N tests" line: nested child runners
  // (e.g. workerE2e spawning `t` in a tmp project) print their own summaries
  // into the captured stream, and the first match would silently report the
  // child's numbers (and mask the parent's failures).
  const ranMatches = [...out.matchAll(/Ran (\d+) tests in (.+?)\. Passed (\d+)\/(\d+)/g)]
  const ranMatch = ranMatches[ranMatches.length - 1]
  const reported = ranMatch ? parseDurationMs(ranMatch[2]) : null
  const tests = ranMatch ? Number(ranMatch[1]) : null
  const pass = ranMatch ? Number(ranMatch[3]) : null

  return {
    wall,
    reported,
    tests,
    pass,
    fail: tests !== null && pass !== null ? tests - pass : null,
    exit: code,
    timedOut,
    loadBefore,
  }
}

const runMode = async () => {
  const mode = flag('mode', 'p')
  const file = flag('file', null)
  const runs = Number(flag('runs', mode === 'p' ? 3 : 1))
  const cold = !!flag('cold', false)
  const force = !!flag('force', false)
  const timeoutMs = Number(flag('timeout', 600_000))
  const resultsPath = path.resolve(String(flag('results', DEFAULT_RESULTS)))

  if (mode === 'single' && !file) {
    console.error('--mode=single requires --file=PATH')
    process.exit(2)
  }
  if (!fs.existsSync(path.join(repoRoot, 'dist', 'bin', 't.js'))) {
    console.error('dist/bin/t.js missing — run `npm run build` first (the runner executes dist).')
    process.exit(2)
  }
  if (distStale()) {
    console.error(
      'WARNING: src is newer than dist — rebuild (`npm run build`) before trusting numbers.',
    )
  }

  const gateLimit = cores() / 4
  const results = []

  for (let i = 0; i < runs; i++) {
    const l1 = load1()
    const gateOk = l1 < gateLimit
    if (!gateOk && !force) {
      console.error(
        `load gate: load1=${l1.toFixed(2)} >= cores/4=${gateLimit.toFixed(2)} — ` +
          `run marked contaminated (compare excludes it). --force to run anyway.`,
      )
    }
    process.stderr.write(
      `[bench ${i + 1}/${runs}] mode=${mode}${file ? ` file=${file}` : ''} cache=${cold ? 'cold' : 'warm'} load1=${l1.toFixed(2)}\n`,
    )
    const r = await runOnce({ mode, file, cold, timeoutMs })
    const rec = {
      ts: new Date().toISOString(),
      mode,
      file: file ?? null,
      cache: cold ? 'cold' : 'warm',
      ...r,
      load1: Number(r.loadBefore.toFixed(2)),
      loadGate: gateOk,
      contaminated: !gateOk || r.timedOut,
      node: process.version,
    }
    results.push(rec)
    fs.mkdirSync(path.dirname(resultsPath), { recursive: true })
    fs.appendFileSync(resultsPath, JSON.stringify(rec) + '\n')
    console.log(
      `  wall=${(r.wall / 1000).toFixed(2)}s reported=${r.reported === null ? '?' : (r.reported / 1000).toFixed(2)}s ` +
        `tests=${r.tests ?? '?'} exit=${r.exit}${r.timedOut ? ' TIMED-OUT' : ''}`,
    )
  }

  if (results.length > 1) {
    const walls = results.filter((r) => !r.contaminated).map((r) => r.wall)
    const reported = results.filter((r) => !r.contaminated).map((r) => r.reported).filter(Boolean)
    console.log(
      `median(wall)=${median(walls) === null ? '?' : (median(walls) / 1000).toFixed(2)}s ` +
        `median(reported)=${median(reported) === null ? '?' : (median(reported) / 1000).toFixed(2)}s ` +
        `(${walls.length}/${results.length} uncontaminated)`,
    )
  }
  console.log(`appended ${results.length} record(s) to ${path.relative(repoRoot, resultsPath)}`)
}

const compareMode = async () => {
  const resultsPath = path.resolve(String(flag('results', DEFAULT_RESULTS)))
  const last = Number(flag('last', 3))
  if (!fs.existsSync(resultsPath)) {
    console.error(`no results file at ${resultsPath}`)
    process.exit(2)
  }
  const rows = fs
    .readFileSync(resultsPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l)
      } catch {
        return null
      }
    })
    .filter(Boolean)

  const clean = rows.filter((r) => !r.contaminated && r.reported !== null)
  const groups = new Map()
  for (const r of clean) {
    const key = `${r.mode}:${r.cache}${r.file ? `:${path.basename(r.file)}` : ''}`
    if (!groups.has(key)) {
      groups.set(key, [])
    }
    groups.get(key).push(r)
  }

  console.log(`results: ${rows.length} total, ${clean.length} comparable\n`)
  console.log(
    'group'.padEnd(34) +
      'n'.padStart(3) +
      'medWall'.padStart(10) +
      'medReported'.padStart(12) +
      'tests'.padStart(7) +
      '  newest ts',
  )
  const ordered = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  const prevByMode = new Map()
  for (const [key, list] of ordered) {
    const recent = list.slice(-last)
    const medWall = median(recent.map((r) => r.wall))
    const medReported = median(recent.map((r) => r.reported))
    const tests = recent[recent.length - 1].tests
    const mode = key.split(':')[0]
    const prev = prevByMode.get(mode)
    const delta =
      prev !== undefined && medReported !== null
        ? `  (${medReported > prev ? '+' : ''}${((medReported - prev) / prev * 100).toFixed(1)}% vs prev ${mode})`
        : ''
    if (medReported !== null) {
      prevByMode.set(mode, medReported)
    }
    console.log(
      key.padEnd(34) +
        String(list.length).padStart(3) +
        `${(medWall / 1000).toFixed(2)}s`.padStart(10) +
        `${(medReported / 1000).toFixed(2)}s`.padStart(12) +
        String(tests ?? '?').padStart(7) +
        `  ${recent[recent.length - 1].ts}${delta}`,
    )
  }
}

if (cmd === 'compare') {
  await compareMode()
} else {
  await runMode()
}

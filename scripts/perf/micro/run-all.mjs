#!/usr/bin/env node
/**
 * Run every micro-benchmark sequentially and print one aggregated table
 * (OPEN_ISSUES.md §1, PERF.md §4.3).
 *
 *   node scripts/perf/micro/run-all.mjs [filter]
 *
 * `filter` (optional substring) limits which micros run (e.g. "compile").
 * Each micro runs in its OWN process (isolation rule: no shared cache dir,
 * env or module state between micros) with a per-micro timeout; a hung or
 * crashed micro is reported, not swallowed. JSON lines from each micro are
 * collected and re-printed grouped, then a compact summary table.
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import fs from '@magic/fs'

const here = path.dirname(fileURLToPath(import.meta.url))
const filter = process.argv[2] ?? ''

const files = (await fs.readdir(here))
  .filter(f => f.endsWith('.mjs') && f !== 'run-all.mjs' && !f.startsWith('_'))
  .filter(f => !filter || f.includes(filter))
  .sort()

if (files.length === 0) {
  console.error(`no micro-benchmarks matched ${JSON.stringify(filter)}`)
  process.exit(2)
}

const PER_MICRO_TIMEOUT_MS = 300_000
const results = []

for (const file of files) {
  process.stderr.write(`\n=== ${file} ===\n`)
  const started = Date.now()
  const rows = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(here, file)], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    let out = ''
    const lines = []
    child.stdout.on('data', d => {
      out += String(d)
    })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill('SIGKILL')
      } catch {
        // already gone
      }
    }, PER_MICRO_TIMEOUT_MS)
    child.on('close', code => {
      clearTimeout(timer)
      for (const l of out.split('\n')) {
        if (!l.trim()) {
          continue
        }
        try {
          lines.push(JSON.parse(l))
        } catch {
          // non-JSON line from the micro (warnings etc.) — ignore
        }
      }
      resolve({ lines, code, timedOut, ms: Date.now() - started })
    })
  })
  if (rows.timedOut) {
    console.error(`[run-all] ${file}: TIMED OUT after ${PER_MICRO_TIMEOUT_MS}ms`)
  } else if (rows.code !== 0) {
    console.error(`[run-all] ${file}: exited ${rows.code}`)
  }
  for (const r of rows.lines) {
    results.push({ ...r, _micro: file })
  }
}

// Compact table — measurement lines only (shape/info lines carry no stats).
const rows = results.filter(r => typeof r.p50 === 'number')
const infos = results.filter(r => typeof r.p50 !== 'number')
for (const r of infos) {
  console.log(`[info] ${r._micro}: ${r.op} = ${JSON.stringify(r.files ?? '')}`)
}
const pad = (s, n) => String(s).padEnd(n).slice(0, n)
console.log('\n' + '='.repeat(100))
console.log(
  pad('micro', 22) +
    pad('op', 22) +
    'iters'.padStart(6) +
    'p50(ms)'.padStart(10) +
    'p95(ms)'.padStart(10) +
    '  note',
)
console.log('-'.repeat(100))
for (const r of rows) {
  console.log(
    pad(r._micro.replace('.mjs', ''), 22) +
      pad(r.op, 22) +
      String(r.iters).padStart(6) +
      String(r.p50).padStart(10) +
      (typeof r.p95 === 'number' ? String(r.p95).padStart(10) : '—'.padStart(10)) +
      '  ' +
      (r.note ?? ''),
  )
}
console.log('='.repeat(100))
console.log(`${rows.length} measurement(s) from ${files.length} micro(s)`)

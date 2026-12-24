#!/usr/bin/env node
/**
 * CPU profile aggregation (OPEN_ISSUES.md §1, PERF.md §4.5).
 *
 *   node scripts/perf/profile.mjs [node-args...] -- [target-args...]
 *   node scripts/perf/profile.mjs -- dist/bin/unit.js -p
 *
 * Runs the target under `node --cpu-prof --cpu-prof-dir <tmp>` and aggregates
 * EVERY .cpuprofile it writes (Node profiles worker threads separately — the
 * file count IS the thread-count-per-run metric from PERF.md §2.3):
 *
 *   1. per-profile self-time table (leaf-frame attribution: the sample's
 *      delta is charged to the frame it landed on)
 *   2. area rollup (node_modules/<pkg>, src/<area>, node: internals)
 *   3. top callers for the hottest functions (parent-frame aggregation)
 *   4. wall vs busy vs avg parallelism (the wait/serialization signal)
 *
 * The target's own stdout/stderr stream through untouched; the report goes
 * to stdout AFTER the run. Profiles are kept under the tmp dir (printed) for
 * follow-up analysis (e.g. speedscope).
 */

import { spawn } from 'node:child_process'
import fs from '@magic/fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Split at `--`: everything before is node-args for the profiled process,
// everything after is the target (script + args). Without `--`, the whole
// arg list is the target and we pass no extra node flags beyond profiling.
const argv = process.argv.slice(2)
const dashDash = argv.indexOf('--')
const nodeArgs = dashDash === -1 ? [] : argv.slice(0, dashDash)
const target = dashDash === -1 ? argv : argv.slice(dashDash + 1)

if (target.length === 0) {
  console.error('usage: profile.mjs [node-args...] -- <script> [args...]')
  console.error('   e.g.: profile.mjs -- dist/bin/unit.js -p')
  process.exit(2)
}

const profDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-cpu-prof-'))

const started = Date.now()
const code = await new Promise((resolve) => {
  const child = spawn(
    process.execPath,
    [...nodeArgs, '--cpu-prof', `--cpu-prof-dir=${profDir}`, ...target],
    { cwd: repoRoot, stdio: 'inherit' },
  )
  child.on('close', (c) => resolve(c))
  child.on('error', () => resolve(1))
})
const wallMs = Date.now() - started

// ---------------------------------------------------------------------------
// Aggregate
// ---------------------------------------------------------------------------

const files = (await fs.readdir(profDir)).filter((f) => f.endsWith('.cpuprofile'))

if (files.length === 0) {
  console.error(`[profile] no .cpuprofile files produced in ${profDir} (exit ${code})`)
  process.exit(code ?? 1)
}

/** id → parents[] (for caller attribution) */
const parentsOf = new Map()
/** callFrame key → self µs */
const selfMs = new Map()
/** area → self µs */
const areaMs = new Map()
/** function key → Map(parentKey → µs) for caller attribution */
const callersOf = new Map()

let totalBusyUs = 0

const areaFor = (url) => {
  if (!url) {
    return '(anonymous)'
  }
  if (url.startsWith('node:')) {
    return url
  }
  let filePath = url
  try {
    if (url.startsWith('file://')) {
      filePath = fileURLToPath(url.split('?')[0])
    }
  } catch {
    // keep raw
  }
  const rel = path.relative(repoRoot, filePath)
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    const parts = rel.split(path.sep)
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0]
  }
  // outside the repo: node_modules/<pkg> or the bare first segment
  const nm = filePath.split(`${path.sep}node_modules${path.sep}`)
  if (nm.length > 1) {
    const rest = nm[nm.length - 1].split(path.sep)
    return rest[0].startsWith('@') ? `node_modules/${rest[0]}/${rest[1]}` : `node_modules/${rest[0]}`
  }
  return filePath.split(path.sep)[0] || '(other)'
}

for (const file of files) {
  let prof
  try {
    prof = JSON.parse(await fs.readFile(path.join(profDir, file), 'utf8'))
  } catch {
    continue
  }
  const nodes = prof.nodes || []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const n of nodes) {
    for (const childId of n.children || []) {
      if (!parentsOf.has(childId)) {
        parentsOf.set(childId, [])
      }
      parentsOf.get(childId).push(n.id)
    }
  }
  const keyOf = (n) => {
    const cf = n.callFrame || {}
    const name = cf.functionName || '(anonymous)'
    const where = cf.url ? `${cf.url.split('/').pop()}:${(cf.lineNumber ?? -1) + 1}` : '(native)'
    return `${name} @ ${where}`
  }
  // Sample i's duration is timeDeltas[i+1] (time until the next sample);
  // the last sample carries no duration. One-sample shift is noise for
  // aggregation — noted for honesty, not corrected.
  const deltas = prof.timeDeltas || []
  const samples = prof.samples || []
  for (let i = 0; i < samples.length; i++) {
    const dur = i + 1 < deltas.length ? deltas[i + 1] : 0
    if (dur <= 0) {
      continue
    }
    const node = byId.get(samples[i])
    if (!node) {
      continue
    }
    totalBusyUs += dur
    const key = keyOf(node)
    selfMs.set(key, (selfMs.get(key) || 0) + dur)
    const area = areaFor(node.callFrame?.url)
    areaMs.set(area, (areaMs.get(area) || 0) + dur)
    // caller attribution: charge this sample's duration to each direct parent
    for (const pid of parentsOf.get(node.id) || []) {
      const pNode = byId.get(pid)
      if (!pNode) {
        continue
      }
      const pKey = keyOf(pNode)
      if (!callersOf.has(key)) {
        callersOf.set(key, new Map())
      }
      const m = callersOf.get(key)
      m.set(pKey, (m.get(pKey) || 0) + dur)
    }
  }
}

const ms = (us) => us / 1000
const pct = (us) => `${((us / totalBusyUs) * 100).toFixed(1).padStart(5)}%`

const avgParallelism = totalBusyUs / 1000 / wallMs

console.log('\n' + '='.repeat(88))
console.log(`[profile] target: node ${target.join(' ')}`)
console.log(
  `[profile] exit=${code} wall=${(wallMs / 1000).toFixed(2)}s profiles=${files.length} (threads) ` +
    `busy=${(totalBusyUs / 1e6).toFixed(2)}s avgParallelism=${avgParallelism.toFixed(2)}`,
)
console.log(`[profile] profiles kept at: ${profDir}`)
console.log('='.repeat(88))

console.log(`\nTop self-time (30) of ${files.length} thread profile(s):`)
const top = [...selfMs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)
for (const [key, us] of top) {
  console.log(`  ${pct(us)}  ${ms(us).toFixed(0).padStart(6)}ms  ${key}`)
}

console.log('\nArea rollup:')
const areas = [...areaMs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)
for (const [area, us] of areas) {
  console.log(`  ${pct(us)}  ${ms(us).toFixed(0).padStart(6)}ms  ${area}`)
}

console.log('\nTop callers of the 5 hottest functions:')
for (const [fn, us] of top.slice(0, 5)) {
  const parents = callersOf.get(fn)
  if (!parents || parents.size === 0) {
    continue
  }
  console.log(`  ${fn} (${ms(us).toFixed(0)}ms)`)
  const topParents = [...parents.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  for (const [pKey, pUs] of topParents) {
    console.log(`      ← ${pKey}  ${ms(pUs).toFixed(0)}ms`)
  }
}

// Profiles are kept (path printed above) for follow-up analysis (speedscope);
// they live under the OS tmp dir and are cleaned by the OS.

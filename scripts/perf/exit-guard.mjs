#!/usr/bin/env node
/**
 * Exit-guard harness (OPEN_ISSUES.md §1/§2, PERF.md §4.2).
 *
 *   node scripts/perf/exit-guard.mjs [--budget=MS] -- node script.mjs [args...]
 *   node scripts/perf/exit-guard.mjs [--budget=MS] script.mjs [args...]
 *
 * Spawns a child and asserts it exits NATURALLY within the budget (default
 * 5s). Two layers:
 *
 *  1. Child backstop (injected via `--import` with a data: URL, so no temp
 *     file): an UNREF'd timer at budget ms. Unref'd is the whole trick —
 *     when the script exits on its own the event loop drains and the timer
 *     never fires (zero effect on healthy runs); when a stuck ref'd handle
 *     keeps the loop alive the timer fires, dumps
 *     process.getActiveResourcesInfo() to stderr and exits 99. That dump is
 *     the diagnosis (which handle type is holding the process).
 *  2. Parent watchdog at budget + 10s: SIGKILL if even the backstop failed
 *     (e.g. the loop is blocked synchronously), reported as a hard hang.
 *
 * Exit codes: 0 = natural exit within budget (PASS); 99 = child backstop
 * fired (HANG, dump on stderr); anything else = the script's own exit code
 * (reported, not judged — the guard only judges hangs); 2 = usage.
 *
 * CI entry points (run each under this guard):
 *   node dist/bin/t.js -f test/exitGuard.ts        (runner shutdown path)
 *   node scripts/perf/fixtures/compile-child.mjs   (manifest worker path)
 *   node scripts/perf/fixtures/record-compile.mjs  (recordCompile path)
 */

import { spawn } from 'node:child_process'

const args = process.argv.slice(2)

const flagNum = (name, def) => {
  const hit = args.find(a => a.startsWith(`--${name}=`))
  return hit ? Number(hit.slice(name.length + 3)) : def
}

const dashDash = args.indexOf('--')
const targetArgs = dashDash === -1 ? args : args.slice(dashDash + 1)
const budget = flagNum('budget', 5000)

if (targetArgs.length === 0) {
  console.error('usage: exit-guard.mjs [--budget=MS] -- <command> [args...]')
  process.exit(2)
}

// Child backstop: unref'd timer -> dump active resources -> exit 99.
// Unref'd so a healthy run is unaffected: the loop drains, the timer never
// fires, the process exits with its own code.
const backstop = `
const budget = Number(process.env.MAGIC_TEST_EXIT_GUARD_BUDGET || 5000)
setTimeout(() => {
  let info = []
  try {
    info = process.getActiveResourcesInfo()
  } catch (e) {
    info = ['<getActiveResourcesInfo failed: ' + e.message + '>']
  }
  const counts = {}
  for (const kind of info) counts[kind] = (counts[kind] || 0) + 1
  const summary = Object.entries(counts)
    .map(([k, n]) => k + (n > 1 ? ' x' + n : ''))
    .join(', ')
  process.stderr.write(
    '\\n[exit-guard] HANG: still alive after ' + budget + 'ms — active resources: ' + summary + '\\n'
  )
  process.exit(99)
}, budget).unref()
`

const backstopUrl = `data:text/javascript,${encodeURIComponent(backstop)}`

const [cmd, ...rest] = targetArgs
const child = spawn(cmd, rest, {
  stdio: 'inherit',
  env: {
    ...process.env,
    MAGIC_TEST_EXIT_GUARD_BUDGET: String(budget),
    NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import=${backstopUrl}`.trim(),
  },
})

let backstopFired = false
child.stderr?.on('data', () => {})

const hardTimer = setTimeout(() => {
  // Backstop itself failed (synchronously blocked loop, etc.) — hard kill.
  try {
    child.kill('SIGKILL')
  } catch {
    // already gone
  }
}, budget + 10_000)

child.on('exit', (code, signal) => {
  clearTimeout(hardTimer)
  if (code === 99) {
    backstopFired = true
    console.error(`[exit-guard] FAIL: child hung (backstop fired at ~${budget}ms)`)
    process.exitCode = 1
  } else if (signal) {
    console.error(`[exit-guard] FAIL: child killed by ${signal} (hard hang — backstop never fired)`)
    process.exitCode = 1
  } else {
    console.log(
      `[exit-guard] PASS: child exited naturally with code ${code}${backstopFired ? '' : ` (budget ${budget}ms)`}`,
    )
  }
})

child.on('error', err => {
  clearTimeout(hardTimer)
  console.error(`[exit-guard] FAIL: could not spawn: ${err.message}`)
  process.exit(2)
})

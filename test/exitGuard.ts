/* ---------------------------------------------------------------------------
 * Exit-guard regression tests (.plans/OPEN_ISSUES.md §2).
 *
 * A process that compiles via the persistent cache (and therefore spawns the
 * manifest writer worker) MUST exit naturally — no process.exit, no backstop —
 * within a bounded wall time. The original leak: `worker.on('message')` re-refs
 * an unref'd worker's port, so every compiling child process hung until an
 * external killer (or the 30s runner backstop). The fix (explicit
 * MessageChannel + idle unref + ref-only-while-mutation-in-flight) must stay
 * pinned: if it regresses, these tests hang-then-fail instead of the whole
 * downstream ecosystem silently leaking processes.
 *
 * Pattern: workerDeath.ts — spawn a throwaway child, guard with SIGKILL above
 * a generous budget, assert natural exit.
 * -------------------------------------------------------------------------- */

import type { Test } from '#src/types.js'

import { spawn } from 'node:child_process'
import fs from '@magic/fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// The compile itself is ~100ms warm; loader import + startup is ~1-2s. The
// budget only has to catch a HANG (the leak), not a slow machine: 15s idle is
// ~7x the healthy path and far below any real leak's lifetime. Under foreign
// load it scales like the workerDeath budgets.
const budgetMs = (): number => ((os.loadavg()[0] ?? 0) > os.availableParallelism() / 2 ? 45_000 : 15_000)

type ChildResult = {
  code: number | null
  out: string
  ms: number
  timedOut: boolean
}

const runChild = async (script: string): Promise<ChildResult> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-exit-guard-'))
  const file = path.join(dir, 'child.mjs')
  await fs.writeFile(file, script)
  const started = Date.now()
  let timedOut = false
  let out = ''
  const child = spawn(process.execPath, [file], {
    cwd: repoRoot,
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', d => {
    out += String(d)
  })
  child.stderr.on('data', d => {
    out += String(d)
  })
  const guard = budgetMs()
  const killTimer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
  }, guard)
  const code = await new Promise<number | null>(resolve => child.on('close', c => resolve(c)))
  clearTimeout(killTimer)
  await fs.rm(dir, { recursive: true, force: true })
  return { code, out, ms: Date.now() - started, timedOut }
}

/**
 * A bare script that imports the compile entry point from dist, compiles a
 * .svelte file (spawning the manifest worker as a side effect), and exits
 * WITHOUT process.exit. The natural-exit-within-budget assertion IS the test.
 *
 * The script does NO filesystem work of its own: the fixture .svelte file is
 * written by the test process (repo context, @magic/fs) and torn down after.
 * The child runs from a tmpdir script file, where a bare '@magic/fs' import
 * could not resolve anyway — keeping it fs-free means every fs operation in
 * this test lives behind @magic/fs, with no node:fs exception.
 */
const compileThenExitScriptFor = (file: string): string => `
import { compileSvelteWithWrite } from ${JSON.stringify(path.join(repoRoot, 'dist/lib/svelte/compile/compileSvelteWithWrite.js'))}
await compileSvelteWithWrite(${JSON.stringify(file)})
console.log('COMPILED_AND_DONE')
// NO process.exit here — if the process does not exit on its own, the child
// guard SIGKILLs it and the test fails on timedOut/code.
`

export default [
  {
    fn: async () => {
      const dir = path.join(repoRoot, 'node_modules/.magic-test-cache/exit-guard-child')
      const file = path.join(dir, 'Plain.svelte')
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(file, '<div>exit guard</div>')
      try {
        const r = await runChild(compileThenExitScriptFor(file))
        return {
          timedOut: r.timedOut,
          code: r.code,
          compiled: r.out.includes('COMPILED_AND_DONE'),
          ms: r.ms,
        }
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    // A hang shows up as timedOut:true + code:null (SIGKILL). A clean run is
    // code 0 well under the budget.
    expect: (v: { timedOut: boolean; code: number | null; compiled: boolean; ms: number }) =>
      v.compiled && !v.timedOut && v.code === 0,
    info: 'a child that compiled via the manifest worker exits naturally (exit-guard, no process.exit)',
  },
  {
    fn: async () => {
      // Second flavor: the runner itself, one trivial file, then natural exit.
      // Guards the whole runner shutdown path (drainIsolationWorkers, manifest
      // teardown, releaseDomHandles) — not just the compile entry point.
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-exit-guard-runner-'))
      try {
        await fs.mkdir(path.join(dir, 'test'), { recursive: true })
        await fs.writeFile(
          path.join(dir, 'package.json'),
          JSON.stringify({ name: 'mt-exit-guard', version: '0.0.1', type: 'module' }),
        )
        await fs.writeFile(
          path.join(dir, 'test', 'trivial.ts'),
          'export default [{ fn: () => 1, expect: 1, info: "trivial" }]\n',
        )
        const started = Date.now()
        let timedOut = false
        let out = ''
        // Strip the parent runner's IPC env: MAGIC_TEST_PATHS would point the
        // grandchild at the PARENT's filtered test paths (relative to the
        // parent repo), and sharding/worker vars would shard or resize it for
        // a run it knows nothing about. The grandchild must see a clean env.
        const childEnv = { ...process.env }
        for (const k of Object.keys(childEnv)) {
          if (
            k === 'MAGIC_TEST_PATHS' ||
            k.startsWith('MAGIC_TEST_SHARDING_') ||
            k === 'MAGIC_TEST_WORKERS' ||
            k === 'MAGIC_TEST_FAILED_ONLY'
          ) {
            delete childEnv[k]
          }
        }
        const child = spawn(
          process.execPath,
          [path.join(repoRoot, 'dist/bin/unit.js'), '-p'],
          {
            cwd: dir,
            env: { ...childEnv, MAGIC_TEST_WORKER_TIMEOUT_MS: '10000' },
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        )
        child.stdout.on('data', d => {
          out += String(d)
        })
        child.stderr.on('data', d => {
          out += String(d)
        })
        const killTimer = setTimeout(() => {
          timedOut = true
          child.kill('SIGKILL')
        }, budgetMs())
        const code = await new Promise<number | null>(resolve => child.on('close', c => resolve(c)))
        clearTimeout(killTimer)
        return {
          timedOut,
          code,
          ran: out.includes('Ran 1 tests'),
          ms: Date.now() - started,
        }
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: { timedOut: boolean; code: number | null; ran: boolean; ms: number }) =>
      v.ran && !v.timedOut && v.code === 0,
    info: 'the runner process itself exits naturally after a -p run (full shutdown path)',
  },
] satisfies Test[]


/* ---------------------------------------------------------------------------
 * Worker-execution e2e scenarios.
 *
 * The worker entry (src/run/worker.ts) and the worker branches of
 * arrayStrategies only execute inside spawned workers/child runs, so they
 * are exercised through throwaway child projects (same pattern as
 * test/workerDeath.ts) and asserted on via exit code + printed report.
 * -------------------------------------------------------------------------- */

import type { Test } from '#src/types.js'

import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const unitBin = path.join(repoRoot, 'dist', 'bin', 'unit.js')

// Generous per-worker timeout for the children: under coverage collection
// (npm run coverage re-execs with NODE_V8_COVERAGE) the children's workers
// run several times slower and the default 8s budget was not enough.
// A busy machine starves the child's workers (they inherit the run's nice'd
// priority), so the backstop scales with the load — otherwise a slow-but-
// alive worker trips it before it ever boots.
const childBackstopEnv = (): Record<string, string> => ({
  MAGIC_TEST_WORKER_TIMEOUT_MS: String(20000 * busyScale()),
})

/**
 * A busy machine starves the child (it inherits this run's nice'd priority),
 * so the child's wall-clock budgets scale with the load: the contract stays
 * tight on an idle machine and is simply "bounded" when the machine is busy.
 */
const busyScale = (): number => ((os.loadavg()[0] ?? 0) > os.availableParallelism() / 2 ? 12 : 1)

/**
 * Each child is a FULL unit.js startup (discovery, TS import, prewarm,
 * worker shims) and the whole tree inherits the parent's nice'd priority —
 * five concurrent child runners oversubscribe the machine and starve each
 * other, which stretches every child's wall time and trips the busyScale
 * budgets. Serialize the child runs: one child process at a time.
 * Same promise-chain pattern as the infoReport suite lock.
 */
let spawnChain: Promise<unknown> = Promise.resolve()
const lockChildRun = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = spawnChain.then(fn)
  spawnChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/**
 * Per-test budget for the serialized runs: a test may queue behind up to
 * four other child runs, each bounded by its own 30s×scale guard, so the
 * stock 30s per-test timeout would fire on the queue wait alone. Scales
 * with the same busy factor as the guards (6 = one run + 4 queued slots).
 */
const childQueueTimeoutMs = (): number => 30_000 * 6 * busyScale()

type ChildResult = {
  code: number | null
  signal: string | null
  out: string
  ms: number
  timedOut: boolean
  label: string
  /** load factor applied to the child's wall-clock budgets (1 or 12) */
  scale: number
}

const runChild = async (
  args: string[],
  cwd: string,
  env: Record<string, string> = {},
  guardMs = 30000,
): Promise<ChildResult> => {
  const scale = busyScale()
  const started = Date.now()
  let timedOut = false
  // A nested run must not inherit the parent's results-file handoff: the
  // child would withhold its summary from stdout and overwrite the parent's
  // file. Children always report to stdout.
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...childBackstopEnv(), ...env }
  delete childEnv.MAGIC_TEST_RESULTS_FILE
  // The children are a vehicle, not a target: their own V8 coverage data
  // would land in the parent's temp dir and skew the merged report.
  delete childEnv.NODE_V8_COVERAGE
  // The parent's output flags reshape the child's report (--fail suppresses
  // 100%-pass suite summaries, --verbose adds pass lines); the assertions
  // below expect the default report shape.
  delete childEnv.MAGIC_TEST_FAILED_ONLY
  delete childEnv.MAGIC_TEST_VERBOSE
  const child = spawn(process.execPath, args, {
    cwd,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let out = ''
  // Children print ANSI colors even when piped — strip them so callers can
  // assert on plain substrings like '2/2 100%' (colors would split it). The
  // regex is built from the char code: a literal \u001b escape trips the
  // no-control-regex lint rule.
  const ANSI_RE = new RegExp(String.fromCharCode(0x1b) + '\\[[0-9;]*m', 'g')
  const strip = (s: string) => s.replace(ANSI_RE, '')
  child.stdout.on('data', d => {
    out += strip(String(d))
  })
  child.stderr.on('data', d => {
    out += strip(String(d))
  })
  const killTimer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
  }, guardMs * scale)
  // 'close' fires after BOTH process exit and stdio EOF — awaiting 'exit'
  // alone can read the report before the pipe has drained (output-loss
  // flake under load).
  const code = await new Promise<number | null>(resolve => child.on('close', c => resolve(c)))
  clearTimeout(killTimer)
  return {
    code,
    signal: child.signalCode ?? null,
    out,
    ms: Date.now() - started,
    timedOut,
    label: '',
    scale,
  }
}

const withChildProject = async (
  label: string,
  source: string,
  env: Record<string, string> = {},
): Promise<ChildResult> => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mt-worker-e2e-'))
  await mkdir(path.join(dir, 'test'), { recursive: true })
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'mt-worker-e2e', version: '0.0.1', type: 'module' }, null, 2),
  )
  await writeFile(path.join(dir, 'test', 'main.ts'), source)
  try {
    return { ...(await lockChildRun(() => runChild([unitBin], dir, env))), label }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export default [
  {
    fn: () =>
      withChildProject(
        'hooks-batch',
        `
export default {
  beforeAll: () => {
    ;(globalThis as Record<string, unknown>).__mtHooks = 'setup'
    return () => {
      delete (globalThis as Record<string, unknown>).__mtHooks
    }
  },
  beforeEach: () => {
    ;(globalThis as Record<string, unknown>).__mtBeforeEach = true
  },
  afterEach: () => {
    delete (globalThis as Record<string, unknown>).__mtBeforeEach
  },
  tests: [
    { fn: () => 1, expect: 1, info: 'runs with beforeEach/afterEach' },
    { fn: () => 2, expect: 2, info: 'second hooked test' },
    { fn: () => { throw new Error('hooks boom') }, expect: 1, info: 'throws inside the worker' },
  ],
}
`,
      ),
    expect: (r: ChildResult) =>
      !r.timedOut &&
      r.code === 1 &&
      r.out.includes('hooks boom') &&
      r.out.includes('Pass: 2/3') &&
      r.ms < 25000 * r.scale,
    timeout: childQueueTimeoutMs(),
    info: 'beforeAll/beforeEach/afterEach run in the batch worker; a throwing test is reported and does not hang the run',
  },
  {
    fn: () =>
      withChildProject(
        'single-mode',
        `
export default [
  {
    before: () => {
      ;(globalThis as Record<string, unknown>).__mtSingle = true
      return () => {
        delete (globalThis as Record<string, unknown>).__mtSingle
      }
    },
    fn: () => 1,
    expect: 1,
    info: 'individual worker 1',
  },
  {
    before: () => {
      ;(globalThis as Record<string, unknown>).__mtSingle = true
      return () => {
        delete (globalThis as Record<string, unknown>).__mtSingle
      }
    },
    fn: () => 2,
    expect: 2,
    info: 'individual worker 2',
  },
]
`,
        { MAGIC_TEST_WORKER_REUSE: '0' },
      ),
    expect: (r: ChildResult) =>
      !r.timedOut && r.code === 0 && r.out.includes('Ran 2 tests') && r.out.includes('100%'),
    timeout: childQueueTimeoutMs(),
    info: 'MAGIC_TEST_WORKER_REUSE=0 runs each hooked test in its own single-mode worker',
  },
  {
    fn: () =>
      withChildProject(
        'setup-failure',
        `
import { isMainThread } from 'node:worker_threads'
if (!isMainThread) {
  throw new Error('setup boom')
}
export default {
  tests: [
    {
      before: () => {
        ;(globalThis as Record<string, unknown>).__mtSetup = 1
        return () => {}
      },
      fn: () => 1,
      expect: 1,
      info: 'never runs',
    },
  ],
}
`,
      ),
    expect: (r: ChildResult) =>
      !r.timedOut && r.code === 1 && r.out.includes('Pass: 0/1') && !r.out.includes('100%'),
    timeout: childQueueTimeoutMs(),
    info: 'a test-file import failure inside the worker fails the whole batch (suite 0/1, exit 1)',
  },
  {
    fn: () =>
      withChildProject(
        'parallel-unhooked',
        `
export default [
  {
    before: () => {
      ;(globalThis as Record<string, unknown>).__mtPar = 1
      return () => {
        delete (globalThis as Record<string, unknown>).__mtPar
      }
    },
    fn: () => 1,
    expect: 1,
    info: 'hooked test (worker)',
  },
  {
    fn: () => {
      ;(globalThis as Record<string, unknown>).__mtPar2 = 1
      delete (globalThis as Record<string, unknown>).__mtPar2
      return 1
    },
    expect: 1,
    info: 'unhooked global-mutating test (parallel main thread)',
  },
]
`,
      ),
    expect: (r: ChildResult) =>
      !r.timedOut && r.code === 0 && r.out.includes('Ran 2 tests') && r.out.includes('100%'),
    timeout: childQueueTimeoutMs(),
    info: 'isolated array suite without beforeAll: hooked test in worker, unhooked test in parallel on the main thread',
  },
  {
    fn: () =>
      withChildProject(
        'natural-exit',
        `
export default [
  {
    fn: () => {
      // Fire-and-forget: never awaited, never cleared. The per-test timer
      // scope sweeps it at test end (the CLI's releaseDomHandles backstop
      // would unref any straggler at teardown) — without either, this 60s
      // ref'd timer keeps the child alive far past the report.
      setTimeout(() => {
        ;(globalThis as Record<string, unknown>).__mtLeakFired = true
      }, 60_000)
      return 1
    },
    expect: 1,
    info: 'leaks a 60s fire-and-forget timer',
  },
]
`,
      ),
    expect: (r: ChildResult) =>
      !r.timedOut && r.code === 0 && r.out.includes('Ran 1 test') && r.ms < 25000 * r.scale,
    timeout: childQueueTimeoutMs(),
    info: 'a leaked fire-and-forget timer does not stall the exit — the child reports and exits well under the 30s backstop',
  },
] satisfies Test[]

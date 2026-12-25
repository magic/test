/**
 * Worker-execution trace (OPEN_ISSUES §6 "worker-profile blind spot").
 *
 * Isolation workers `.terminate()` after every round-trip, so `--cpu-prof`
 * never flushes their profiles — the ~5s execution phase was invisible to
 * the profiler (main thread 96.9% idle, profiles=1). This is the ruler
 * instead of a profiler: with MAGIC_TEST_WORKER_TRACE=1 every worker
 * round-trip in the runner process is counted and timed (spawn → settle),
 * and a summary prints to stderr at the end of the run.
 *
 * It answers the question the micros raised (worker-roundtrip single=181ms
 * vs batch-4=184ms): how many round-trips does a full run make, single vs
 * batch, what does the per-op cost distribution look like, and how many
 * spawns/terminations/timeouts happen.
 *
 * Zero overhead when the env var is unset (every hook short-circuits).
 */

export type WorkerTraceOutcome = 'ok' | 'error' | 'timeout'

export interface WorkerTraceOp {
  /** single-test round-trip vs multi-test batch round-trip */
  kind: 'single' | 'batch'
  /** spawn → settle wall time in ms */
  ms: number
  /** tests this round-trip carried (1 for single, N for batch) */
  tests: number
  outcome: WorkerTraceOutcome
  /**
   * Worker-side phase timings (setup/beforeAll/prewarm/run/cleanup, ms) when
   * the worker reported them. (main ms − Σ phases) = worker bootstrap + IPC.
   */
  phases?: Record<string, number>
}

const enabled = (): boolean => process.env.MAGIC_TEST_WORKER_TRACE === '1'

const ops: WorkerTraceOp[] = []
let spawnCount = 0
let terminationCount = 0

/* -- worker side ----------------------------------------------------------
 * One thread-local phase record per worker (the worker runs exactly one op;
 * it posts the record to the parent BEFORE the result message — same port,
 * FIFO — and the parent correlates via the worker object in a WeakMap).
 * -------------------------------------------------------------------------- */

const phaseRecord: Record<string, number> = {}

/** @internal — called inside the isolation worker to time a phase */
export const workerTracePhase = (name: string, ms: number): void => {
  if (enabled()) {
    phaseRecord[name] = Math.round(ms)
  }
}

/**
 * @internal — post the collected phases to the parent (no-op when disabled
 * or empty). MUST run before the result message: the parent's message
 * handler treats a `{__mtWorkerPhases}`-shaped message as a phase report and
 * waits for the result. `__mtBootAt` carries the ABSOLUTE performance.now()
 * of the worker's first module evaluation — same time base across threads,
 * so the parent can derive spawn→first-import (thread creation + isolate +
 * module fetch), which no in-worker timer can see.
 */
export const postWorkerPhases = (post: (message: unknown) => void): void => {
  if (!enabled()) {
    return
  }
  const keys = Object.keys(phaseRecord)
  if (keys.length > 0) {
    const bootAt = (globalThis as Record<string, unknown>).__mtWorkerBootMs as number | undefined
    post({ __mtWorkerPhases: { ...phaseRecord }, __mtBootAt: bootAt ?? null })
  }
}

/* -- main side ------------------------------------------------------------ */

interface WorkerPhasesReport {
  phases?: Record<string, number>
  /** absolute performance.now() of the worker's first module evaluation */
  bootAt?: number
}

const phasesByWorker = new WeakMap<object, WorkerPhasesReport>()

/** @internal — parent records a worker's phase report (keyed by worker) */
export const recordWorkerPhases = (
  worker: object,
  phases: Record<string, number> | undefined,
  bootAt?: number,
): void => {
  if (enabled()) {
    phasesByWorker.set(worker, { phases, bootAt })
  }
}

/** @internal — parent consumes a worker's phase report (one-shot) */
export const takeWorkerPhases = (worker: object): WorkerPhasesReport | undefined => {
  const report = phasesByWorker.get(worker)
  if (report) {
    phasesByWorker.delete(worker)
  }
  return report
}

/**
 * Merge the worker's phases with the parent-derived spawn→first-import gap
 * (thread creation + isolate + module fetch — invisible to in-worker
 * timers). performance.now() shares its time base across threads, so
 * `bootAt - started` is exactly that gap.
 */
export const mergeSpawnToBoot = (
  report: WorkerPhasesReport | undefined,
  started: number,
): Record<string, number> | undefined => {
  if (!report) {
    return undefined
  }
  const merged: Record<string, number> = { ...(report.phases ?? {}) }
  if (typeof report.bootAt === 'number') {
    merged['spawn→boot'] = Math.max(0, Math.round(report.bootAt - started))
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}

/** @internal — count one worker spawn (called from spawnWorker) */
export const traceWorkerSpawn = (): void => {
  if (enabled()) {
    spawnCount++
  }
}

/** @internal — count one tracked termination (called from trackTermination) */
export const traceWorkerTermination = (): void => {
  if (enabled()) {
    terminationCount++
  }
}

/** @internal — record one settled round-trip (called from execute*InWorker) */
export const traceWorkerOp = (op: WorkerTraceOp): void => {
  if (enabled()) {
    ops.push(op)
  }
}

/** @internal test helper — reset all collected state */
export const resetWorkerTrace = (): void => {
  ops.length = 0
  spawnCount = 0
  terminationCount = 0
}

const percentile = (sortedMs: number[], p: number): number => {
  if (sortedMs.length === 0) {
    return 0
  }
  const idx = Math.min(sortedMs.length - 1, Math.floor(sortedMs.length * p))
  return Math.round(sortedMs[idx] ?? 0)
}

const formatKind = (rs: WorkerTraceOp[]): string => {
  if (rs.length === 0) {
    return 'none'
  }
  const ms = rs.map(r => r.ms).sort((a, b) => a - b)
  const tests = rs.reduce((sum, r) => sum + r.tests, 0)
  const bad = rs.filter(r => r.outcome !== 'ok').length
  const avg = Math.round(ms.reduce((s, m) => s + m, 0) / ms.length)
  return (
    `n=${rs.length} tests=${tests} avg=${avg}ms p50=${percentile(ms, 0.5)}ms ` +
    `p95=${percentile(ms, 0.95)}ms max=${ms[ms.length - 1]}ms` +
    (bad > 0 ? ` bad=${bad}` : '')
  )
}

/** Per-phase p50/avg across all reported ops (worker-side breakdown). */
const formatPhases = (rs: WorkerTraceOp[]): string => {
  const names = new Set<string>()
  for (const r of rs) {
    for (const k of Object.keys(r.phases ?? {})) {
      names.add(k)
    }
  }
  if (names.size === 0) {
    return ''
  }
  const parts: string[] = []
  for (const name of [...names].sort()) {
    const values = rs
      .map(r => r.phases?.[name])
      .filter((v): v is number => typeof v === 'number')
      .sort((a, b) => a - b)
    if (values.length === 0) {
      continue
    }
    const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length)
    parts.push(
      `${name} p50=${percentile(values, 0.5)}ms avg=${avg}ms max=${values[values.length - 1]}ms`,
    )
  }
  return parts.length > 0 ? `\n[worker-trace]   phases: ${parts.join(', ')}` : ''
}

/**
 * Residual = op wall − Σ reported phases: everything outside the measured
 * worker phases (result post + IPC delivery + main-thread processing + any
 * unmeasured worker time). Ops without a phase report are skipped — their
 * residual would be the whole op and would distort the stat.
 */
const formatResidual = (rs: WorkerTraceOp[]): string => {
  const residuals = rs
    .filter(r => r.phases !== undefined)
    .map(r => {
      const phaseSum = Object.values(r.phases ?? {}).reduce((s, v) => s + v, 0)
      return r.ms - phaseSum
    })
    .sort((a, b) => a - b)
  if (residuals.length === 0) {
    return ''
  }
  const avg = Math.round(residuals.reduce((s, v) => s + v, 0) / residuals.length)
  return `residual p50=${percentile(residuals, 0.5)}ms avg=${avg}ms max=${Math.round(residuals[residuals.length - 1] ?? 0)}ms (n=${residuals.length})`
}

/**
 * Pure formatter (testable without stderr capture). `null` returns '' for
 * the disabled/empty case.
 */
export const formatWorkerTrace = (
  collectedOps: WorkerTraceOp[],
  spawns: number,
  terminations: number,
): string => {
  if (collectedOps.length === 0) {
    return ''
  }
  const singles = collectedOps.filter(r => r.kind === 'single')
  const batches = collectedOps.filter(r => r.kind === 'batch')
  const workerTests = collectedOps.reduce((sum, r) => sum + r.tests, 0)
  const timeouts = collectedOps.filter(r => r.outcome === 'timeout').length
  return (
    `[worker-trace] spawns=${spawns} roundTrips=${collectedOps.length} ` +
    `testsViaWorkers=${workerTests} terminations=${terminations}` +
    (timeouts > 0 ? ` timeouts=${timeouts}` : '') +
    `\n[worker-trace]   single: ${formatKind(singles)}` +
    `\n[worker-trace]   batch:  ${formatKind(batches)}` +
    formatPhases(collectedOps) +
    (formatResidual(collectedOps) ? `\n[worker-trace]   ${formatResidual(collectedOps)}` : '') +
    '\n'
  )
}

/**
 * Print the run's worker trace to stderr (run end, after termination
 * drain). No-op when disabled or when no round-trips happened.
 */
export const printWorkerTraceSummary = (): void => {
  if (!enabled()) {
    return
  }
  const text = formatWorkerTrace(ops, spawnCount, terminationCount)
  if (text) {
    process.stderr.write(text)
  }
}

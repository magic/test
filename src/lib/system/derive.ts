/**
 * Pure resource-to-knob formulas.
 *
 * Every function is a pure calculation with no I/O and no env access, so the
 * sizing rules can be tested directly and reviewed in isolation. Env overrides
 * are applied by the caller (see index.ts), and an explicit override ALWAYS
 * wins over anything derived here.
 *
 * Sizing rules of thumb, and why they differ:
 *  - Worker counts FLOOR the CPU count. A worker is a full V8 isolate doing
 *    compile + DOM work; oversubscribing a quota we cannot honour just adds
 *    context switches and redundant module-graph imports.
 *  - Import concurrency CEILs it. Collection is 50 concurrent dynamic imports
 *    that mostly wait on each other; over-subscribing costs queue time (now
 *    absorbed by the collection stall watchdog) while under-subscribing would
 *    serialize the single biggest phase of a cold run.
 */

import is from '@magic/types'

const MB = 1024 * 1024

/** Default per-worker memory budget until measured per package (see docs). */
export const DEFAULT_WORKER_MEM_BYTES = 512 * MB

/** Fraction of the memory limit that workers may claim (rest: main thread, page cache, headroom). */
export const MEMORY_HEADROOM = 0.75

export interface CollectionConcurrencyOptions {
  min?: number
  max?: number
  perCpu?: number
}

/**
 * Test-file import concurrency for the collection walk.
 *
 * 16 cores -> 50 (unchanged from the old hardcoded value), 1 core -> 4.
 * The old constant 50 was sized for a workstation and was the direct cause of
 * per-file import timeouts inside a 1-CPU container.
 */
export const deriveCollectionConcurrency = (
  cpus: number,
  { min = 4, max = 50, perCpu = 4 }: CollectionConcurrencyOptions = {},
): number => {
  const whole = Math.max(1, Math.ceil(cpus))
  return Math.min(max, Math.max(min, whole * perCpu))
}

export interface WorkerLimitInput {
  /** fractional CPU count (see resources.ts) */
  cpus: number
  /** memory limit in bytes, undefined when unlimited */
  memoryLimit: number | undefined
  /** hard cap from the caller (DEFAULT_WORKER_CAP / IDLE_WORKER_CAP) */
  cap: number
  workerMemBytes?: number
}

/**
 * Auto worker count: bounded by CPU, by memory, and by the caller's cap.
 *
 * The memory bound is what protects a `--memory=2g` container: hitting the
 * cgroup limit means SIGKILL, which no try/catch can observe, so it has to be
 * sized for up front rather than reacted to.
 */
export const deriveWorkerLimit = ({
  cpus,
  memoryLimit,
  cap,
  workerMemBytes = DEFAULT_WORKER_MEM_BYTES,
}: WorkerLimitInput): number => {
  const whole = Math.max(1, Math.floor(cpus))
  const byCpu = Math.max(1, whole - (whole >= 4 ? 2 : 0))

  let byMemory = Infinity
  if (is.number(memoryLimit) && memoryLimit > 0 && workerMemBytes > 0) {
    byMemory = Math.floor((memoryLimit * MEMORY_HEADROOM) / workerMemBytes)
  }

  return Math.max(1, Math.min(byCpu, byMemory, Math.max(1, cap)))
}

export interface PrewarmWorkersOptions {
  max?: number
}

/** Prewarm thread count: half the CPUs, never more than the stock 4. */
export const derivePrewarmWorkers = (
  cpus: number,
  { max = 4 }: PrewarmWorkersOptions = {},
): number => Math.min(max, Math.max(1, Math.floor(Math.max(1, Math.floor(cpus)) / 2)))

/** Svelte barrel-compile parallelism: one per CPU, never more than the stock 5. */
export const deriveParallelMapConcurrency = (cpus: number, max = 5): number =>
  Math.min(max, Math.max(1, Math.floor(Math.max(1, Math.floor(cpus)))))

export interface MaxOldSpaceInput {
  /** cgroup memory limit in bytes, undefined when unlimited */
  memoryLimit: number | undefined
  /** isolates that may each allocate up to the limit (main + workers) */
  isolates: number
  /** Node's own default heap limit for this machine, in MiB */
  nodeDefaultMb: number
  /** below this the guard is useless and is skipped entirely */
  floorMb?: number
  /** fraction of the limit to reserve for the heap */
  headroom?: number
}

/**
 * `--max-old-space-size` in MiB, or undefined when it should not be set.
 *
 * Node derives its default old-space limit from os.totalmem() - the HOST total
 * - so inside a 2 GiB container on a 64 GiB host V8 grows toward several GiB
 * before it ever throws. The kernel OOM-kills first: exit 137, no stack, no
 * report. Sizing the heap from the cgroup limit converts that into a catchable
 * "JavaScript heap out of memory" that names the suite.
 *
 * Rules: never RAISE the default, skip when no limit is known, skip when the
 * computed value is too small to be useful, and divide by the isolate count
 * because the flag applies per isolate, not per process.
 */
export const deriveMaxOldSpaceMb = ({
  memoryLimit,
  isolates,
  nodeDefaultMb,
  floorMb = 256,
  headroom = MEMORY_HEADROOM,
}: MaxOldSpaceInput): number | undefined => {
  if (!is.number(memoryLimit) || memoryLimit <= 0) {
    return undefined
  }
  const perIsolateMb = Math.floor((memoryLimit * headroom) / Math.max(1, isolates) / MB)
  if (perIsolateMb < floorMb) {
    return undefined
  }
  return Math.min(perIsolateMb, nodeDefaultMb)
}

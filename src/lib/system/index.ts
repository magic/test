/**
 * System-resource façade: the single place the runner asks "what does this
 * machine actually have, and what should I do about it".
 *
 * Layers:
 *   cgroup.ts    pure parsers (no I/O)
 *   resources.ts detection via an injected reader (cgroup v1/v2 + affinity)
 *   derive.ts    pure CPU/memory → knob formulas
 *   pressure.ts  runtime PSI / throttle sampling (container-safe loadavg)
 *   index.ts     memoized detection + env overrides + the debug banner
 *
 * Nothing here may throw at import time: this module is pulled in by the
 * loader thread, the collector and every worker.
 */

import v8 from 'node:v8'

import is from '@magic/types'

import { type Reader, type PsiValues } from './cgroup.js'
import {
  type MaxOldSpaceInput,
  deriveCollectionConcurrency,
  deriveMaxOldSpaceMb,
  deriveParallelMapConcurrency,
  derivePrewarmWorkers,
  DEFAULT_WORKER_MEM_BYTES,
} from './derive.js'
import { type PressureSample, createThrottleSampler, pressureVerdict } from './pressure.js'
import { type SystemResources, detectResources } from './resources.js'

export type { Reader, SystemResources, PressureSample, PsiValues }
export {
  deriveCollectionConcurrency,
  deriveMaxOldSpaceMb,
  deriveParallelMapConcurrency,
  derivePrewarmWorkers,
  deriveWorkerLimit,
  DEFAULT_WORKER_MEM_BYTES,
  DEFAULT_WORKER_MEM_BYTES as WORKER_MEM_BYTES,
} from './derive.js'
export { detectResources } from './resources.js'
export {
  PSI_HOT,
  PSI_SEVERE,
  THROTTLE_RATIO_WARN,
  THROTTLE_RATIO_CRITICAL,
  MEM_ANON_RATIO_WARN,
  MEM_ANON_RATIO_CRITICAL,
  computeLimitFromPressure,
  createThrottleSampler,
  pressureVerdict,
  samplePressure,
} from './pressure.js'

const MB = 1024 * 1024

/** Below this many effective CPUs the stock wall-clock budgets are too tight. */
export const SMALL_CONTAINER_CPUS = 2

let cached: SystemResources | null = null

/**
 * Detect system resources once per process. Detection costs a handful of small
 * file reads; every worker thread pays it once.
 */
export const getSystem = (): SystemResources => {
  cached ??= detectResources()
  return cached
}

/** Test hook: drop the memoized detection (next call re-reads). */
export const resetSystemCacheForTests = (resources?: SystemResources): void => {
  cached = resources ?? null
}

const envNumber = (name: string): number | undefined => {
  const raw = process.env[name]
  if (raw === undefined || raw === '') {
    return undefined
  }
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

export const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 * MB) {
    return `${(bytes / (1024 * MB)).toFixed(1)} GiB`
  }
  return `${Math.round(bytes / MB)} MiB`
}

/**
 * Test-file import concurrency for the collection walk, honouring
 * MAGIC_TEST_COLLECTION_CONCURRENCY. Sized from the EFFECTIVE (container-aware)
 * CPU count - ceil'ed, since queueing an import is cheaper than serializing it.
 */
export const getCollectionConcurrency = (): number => {
  const override = envNumber('MAGIC_TEST_COLLECTION_CONCURRENCY')
  if (override !== undefined) {
    return Math.max(1, Math.floor(override))
  }
  return deriveCollectionConcurrency(getSystem().cpus.raw)
}

/** Per-worker memory budget for the auto worker cap (MAGIC_TEST_WORKER_MEM_MB). */
export const getWorkerMemBytes = (): number => {
  const overrideMb = envNumber('MAGIC_TEST_WORKER_MEM_MB')
  if (overrideMb !== undefined && overrideMb > 0) {
    return overrideMb * MB
  }
  return DEFAULT_WORKER_MEM_BYTES
}

/**
 * `--max-old-space-size` for the child, or undefined when it should not be set.
 * Only ever LOWERs Node's default (see derive.ts).
 */
export const getMaxOldSpaceMb = (isolates: number): number | undefined => {
  const overrideMb = envNumber('MAGIC_TEST_MAX_OLD_SPACE_MB')
  if (overrideMb !== undefined) {
    return Math.max(1, Math.floor(overrideMb))
  }
  const { memory } = getSystem()
  const nodeDefaultMb = Math.floor(v8.getHeapStatistics().heap_size_limit / MB)
  const input: MaxOldSpaceInput = {
    memoryLimit: memory.limit,
    isolates,
    nodeDefaultMb,
  }
  return deriveMaxOldSpaceMb(input)
}

/** Prewarm thread count (MAGIC_TEST_PREWARM_WORKERS wins). */
export const getPrewarmWorkers = (): number => {
  const override = envNumber('MAGIC_TEST_PREWARM_WORKERS')
  if (override !== undefined) {
    return Math.max(1, Math.floor(override))
  }
  return derivePrewarmWorkers(getSystem().cpus.raw)
}

/** Svelte barrel-compile concurrency (MAGIC_TEST_COMPILE_CONCURRENCY wins). */
export const getCompileConcurrency = (): number => {
  const override = envNumber('MAGIC_TEST_COMPILE_CONCURRENCY')
  if (override !== undefined) {
    return Math.max(1, Math.floor(override))
  }
  return deriveParallelMapConcurrency(getSystem().cpus.raw)
}

/**
 * Whether wall-clock budgets should be raised for this machine: a tiny
 * container (stock 30 s budgets are sized for a workstation) or a container
 * that is measurably stalled right now.
 */
export const isResourceStarved = (): boolean => {
  const { cpus } = getSystem()
  if (cpus.effective <= SMALL_CONTAINER_CPUS) {
    return true
  }
  return pressureVerdict(getPressureSample()).hot
}

const throttleSampler = createThrottleSampler()

/**
 * One pressure sample including the memory-anon ratio. This is the sample ALL
 * decisions use (budgets, adaptive pool limit, banner): it carries the
 * per-interval throttle delta, not the container-lifetime cumulative value.
 */
export const getPressureSample = (): PressureSample => {
  const base = throttleSampler.sample()
  const { memory } = getSystem()
  if (is.number(memory.anon) && is.number(memory.limit) && memory.limit > 0) {
    base.memAnonRatio = memory.anon / memory.limit
  }
  return base
}

/**
 * One-line environment summary for logs and bug reports. Printed with
 * --verbose / --timing / MAGIC_TEST_ENV_INFO=1, and always included in the
 * collection-failure message so a CI log alone is enough to debug it.
 */
export const describeSystem = (): string => {
  const sys = getSystem()
  const { cpus, memory } = sys

  const parts: string[] = []
  parts.push(
    sys.cgroupVersion === 0
      ? 'cgroup: none (host)'
      : `cgroup: v${sys.cgroupVersion}${sys.cgroupRoot ? ` (${sys.cgroupRoot})` : ''}`,
  )

  const cpuBits = [`cpus ${cpus.raw.toFixed(2)} → ${cpus.effective}`]
  if (cpus.quota !== undefined) {
    cpuBits.push(`quota ${cpus.quota}`)
  }
  if (cpus.cpuset !== undefined) {
    cpuBits.push(`cpuset ${cpus.cpuset}`)
  }
  if (cpus.affinity !== cpus.effective) {
    cpuBits.push(`affinity ${cpus.affinity}`)
  }
  parts.push(cpuBits.join(', '))

  const memBits = [memory.limit ? formatBytes(memory.limit) : formatBytes(memory.total)]
  if (memory.limit && is.number(memory.anon)) {
    memBits.push(`anon ${formatBytes(memory.anon)}`)
  }
  parts.push(`mem ${memBits.join(', ')}`)

  const verdict = pressureVerdict(getPressureSample())
  parts.push(verdict.hot ? `pressure: ${verdict.reason}` : 'pressure: ok')

  return `env: ${parts.join(' · ')}`
}

/** True when the verbose/banner output should be printed. */
export const shouldDescribeSystem = (): boolean =>
  process.env.MAGIC_TEST_VERBOSE === '1' ||
  process.env.MAGIC_TEST_TIMING === '1' ||
  process.env.MAGIC_TEST_ENV_INFO === '1'

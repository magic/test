/**
 * Runtime pressure sampling - the container-safe replacement for loadavg.
 *
 * `os.loadavg()` reads /proc/loadavg, which is NOT namespaced: inside a
 * container it reports the host's load, so a suite running alone in a
 * 1-CPU container on an idle host sees load 0.0 and concludes it has the
 * machine to itself. cgroup v2 Pressure Stall Information (PSI) and
 * `cpu.stat`'s throttle counters ARE per-container, so they are preferred:
 *
 *   cpu.pressure   "some avg10=…"  → % of time tasks were stalled on CPU
 *   memory.pressure               → % of time stalled on memory
 *   io.pressure                  → % of time stalled on IO
 *   cpu.stat         throttled_usec → time lost to CFS bandwidth throttling
 *
 * loadavg is kept as a last-resort fallback for hosts without cgroup v2
 * (bare metal macOS/Windows, cgroup v1 without PSI).
 */

import os from 'node:os'

import fs from '@magic/fs'

import { type Reader, parseCpuStat, parsePsiLine } from './cgroup.js'

const readFileOrUndefined: Reader = p => {
  try {
    return fs.readFileSync(p, 'utf-8')
  } catch {
    return undefined
  }
}

/** PSI `some avg10` above this means the container is meaningfully stalled. */
export const PSI_HOT = 10
/** …and above this it is badly stalled. */
export const PSI_SEVERE = 25
/** Anonymous memory above this fraction of the limit is OOM territory. */
export const MEM_ANON_RATIO_WARN = 0.8
export const MEM_ANON_RATIO_CRITICAL = 0.9
/** Fraction of wall time spent CPU-throttled before we treat it as starvation. */
export const THROTTLE_RATIO_WARN = 0.25
export const THROTTLE_RATIO_CRITICAL = 0.5

export interface PressureSample {
  /** which signal produced this sample (drives the fallback chain) */
  source: 'psi' | 'cpu.stat' | 'loadavg' | 'none'
  /** PSI `some avg10` percentages, when cgroup v2 PSI is available */
  cpuSome10?: number
  memSome10?: number
  ioSome10?: number
  /** fraction of the sampling interval lost to CFS throttling (delta based) */
  throttledRatio?: number
  /** anon / memory.limit, when both are known */
  memAnonRatio?: number
  /** os.loadavg()[0] - host load, only meaningful outside a container */
  load1?: number
}

/**
 * Take one pressure sample. `read` is injectable for tests; the default never
 * throws. Cheap enough to call on the adaptive tick (a handful of small files).
 */
export const samplePressure = (read: Reader = readFileOrUndefined): PressureSample => {
  const root = process.env.MAGIC_TEST_CGROUP_ROOT ?? '/sys/fs/cgroup'

  const cpuPsi = parsePsiLine(read(`${root}/cpu.pressure`), 'some')
  const memPsi = parsePsiLine(read(`${root}/memory.pressure`), 'some')
  const ioPsi = parsePsiLine(read(`${root}/io.pressure`), 'some')

  const sample: PressureSample = { source: 'none' }

  if (cpuPsi) {
    sample.source = 'psi'
    sample.cpuSome10 = cpuPsi.avg10
  }
  if (memPsi) {
    sample.source = sample.source === 'none' ? 'psi' : sample.source
    sample.memSome10 = memPsi.avg10
  }
  if (ioPsi) {
    sample.source = sample.source === 'none' ? 'psi' : sample.source
    sample.ioSome10 = ioPsi.avg10
  }

  const throttledUsec = parseCpuStat(read(`${root}/cpu.stat`), 'throttled_usec')
  const [load1] = os.loadavg()
  if (typeof load1 === 'number') {
    sample.load1 = load1
  }

  if (sample.source === 'none' && sample.load1 !== undefined) {
    sample.source = 'loadavg'
  }
  if (sample.source === 'none') {
    return sample
  }

  // CUMULATIVE throttled seconds. Decision code must use createThrottleSampler()
  // (per-interval delta) instead: on a long-running container the cumulative
  // value only ever grows and would read as permanent starvation.
  if (typeof throttledUsec === 'number') {
    sample.throttledRatio = throttledUsec / 1_000_000
  }

  return sample
}

/**
 * Create a sampler that keeps a `cpu.stat` baseline so `throttledRatio`
 * reflects the time since the previous call rather than the container's whole
 * lifetime (a cumulative value would report "severely throttled" forever on a
 * long-running container). Returns undefined until the second call.
 */
export const createThrottleSampler = (
  read: Reader = readFileOrUndefined,
): {
  sample: () => PressureSample
  reset: () => void
} => {
  let lastUsec: number | undefined
  let lastAt = Date.now()

  return {
    reset: () => {
      lastUsec = undefined
      lastAt = Date.now()
    },
    sample: (): PressureSample => {
      const base = samplePressure(read)
      const root = process.env.MAGIC_TEST_CGROUP_ROOT ?? '/sys/fs/cgroup'
      const usec = parseCpuStat(read(`${root}/cpu.stat`), 'throttled_usec')
      const now = Date.now()
      const elapsedMs = Math.max(1, now - lastAt)
      lastAt = now

      if (typeof usec === 'number') {
        if (typeof lastUsec === 'number' && usec >= lastUsec) {
          base.throttledRatio = Math.min(1, (usec - lastUsec) / 1_000 / elapsedMs)
        }
        lastUsec = usec
      }

      return base
    },
  }
}

export interface PressureVerdict {
  hot: boolean
  severe: boolean
  reason?: string
}

/**
 * Is the container stalled right now? Pure decision over a sample so it can be
 * tested without a container.
 */
export const pressureVerdict = (sample: PressureSample): PressureVerdict => {
  const reasons: string[] = []
  let severe = false

  const check = (label: string, value: number | undefined, warn: number, crit: number): void => {
    if (typeof value !== 'number') {
      return
    }
    if (value >= crit) {
      severe = true
      reasons.push(`${label} ${value.toFixed(1)}% (>= ${crit})`)
    } else if (value >= warn) {
      reasons.push(`${label} ${value.toFixed(1)}% (>= ${warn})`)
    }
  }

  check('cpu stall', sample.cpuSome10, PSI_HOT, PSI_SEVERE)
  check('memory stall', sample.memSome10, PSI_HOT, PSI_SEVERE)
  check('io stall', sample.ioSome10, PSI_HOT, PSI_SEVERE)

  if (typeof sample.throttledRatio === 'number') {
    const pct = sample.throttledRatio * 100
    if (sample.throttledRatio >= THROTTLE_RATIO_CRITICAL) {
      severe = true
      reasons.push(`cpu throttled ${pct.toFixed(0)}% of wall time`)
    } else if (sample.throttledRatio >= THROTTLE_RATIO_WARN) {
      reasons.push(`cpu throttled ${pct.toFixed(0)}% of wall time`)
    }
  }

  if (typeof sample.memAnonRatio === 'number') {
    if (sample.memAnonRatio >= MEM_ANON_RATIO_CRITICAL) {
      severe = true
      reasons.push(`memory ${(sample.memAnonRatio * 100).toFixed(0)}% of limit`)
    } else if (sample.memAnonRatio >= MEM_ANON_RATIO_WARN) {
      reasons.push(`memory ${(sample.memAnonRatio * 100).toFixed(0)}% of limit`)
    }
  }

  return {
    hot: reasons.length > 0,
    severe,
    reason: reasons.length > 0 ? reasons.join(', ') : undefined,
  }
}

/**
 * Pressure-driven worker limit. Takes the MINIMUM across every signal that
 * fires, so the worst resource wins. Returns `configured` untouched when no
 * signal is hot - including on machines where no container signal exists at
 * all (source 'none'/'loadavg' carry no percentages).
 */
export const computeLimitFromPressure = (configured: number, sample: PressureSample): number => {
  const verdict = pressureVerdict(sample)
  if (!verdict.hot) {
    return configured
  }

  const sev = (value: number | undefined, warn: number, crit: number): number | undefined => {
    if (typeof value !== 'number') {
      return undefined
    }
    if (value >= crit) {
      return 1
    }
    if (value >= warn) {
      return Math.max(1, Math.ceil(configured / 2))
    }
    return undefined
  }

  const candidates = [
    sev(sample.cpuSome10, PSI_HOT, PSI_SEVERE),
    sev(sample.memSome10, PSI_HOT, PSI_SEVERE),
    sev(sample.ioSome10, PSI_HOT, PSI_SEVERE),
    sev(sample.throttledRatio, THROTTLE_RATIO_WARN, THROTTLE_RATIO_CRITICAL),
    sample.memAnonRatio !== undefined && sample.memAnonRatio >= MEM_ANON_RATIO_CRITICAL
      ? 1
      : sample.memAnonRatio !== undefined && sample.memAnonRatio >= MEM_ANON_RATIO_WARN
        ? Math.max(1, Math.ceil(configured / 2))
        : undefined,
  ].filter((v): v is number => typeof v === 'number')

  if (candidates.length === 0) {
    return configured
  }
  return Math.max(1, Math.min(configured, ...candidates))
}

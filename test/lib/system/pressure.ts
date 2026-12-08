import type { Reader } from '#lib/system/cgroup.js'
import type { Test } from '#src/types.js'

import {
  MEM_ANON_RATIO_CRITICAL,
  PSI_HOT,
  PSI_SEVERE,
  computeLimitFromPressure,
  createThrottleSampler,
  pressureVerdict,
  samplePressure,
} from '#lib/system/pressure.js'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

const ROOT = '/sys/fs/cgroup'

const fixtures =
  (files: Record<string, string>): Reader =>
  p =>
    files[p]

const psi = (avg10: number): string =>
  `some avg10=${avg10.toFixed(2)} avg60=0.00 avg300=0.00 total=0\nfull avg10=0.00\n`

export default [
  // ---- samplePressure ----
  {
    fn: () =>
      samplePressure(
        fixtures({ [`${ROOT}/cpu.pressure`]: psi(3), [`${ROOT}/memory.pressure`]: psi(0) }),
      ),
    expect: (v: { source: string; cpuSome10?: number; memSome10?: number }) =>
      v.source === 'psi' && v.cpuSome10 === 3 && v.memSome10 === 0,
    info: 'samplePressure prefers cgroup PSI over loadavg',
  },
  {
    fn: () => samplePressure(fixtures({})).source,
    expect: (v: string) => v === 'loadavg' || v === 'none',
    info: 'without cgroup files it falls back to loadavg (or reports none)',
  },
  {
    fn: () => {
      const before = samplePressure(fixtures({ [`${ROOT}/cpu.stat`]: 'throttled_usec 5000000\n' }))
      return before.throttledRatio
    },
    expect: (v: number) => v === 5,
    info: 'a bare cpu.stat sample reports the cumulative throttled seconds',
  },

  // ---- pressureVerdict ----
  {
    fn: () => pressureVerdict({ source: 'psi', cpuSome10: 0 }),
    expect: { hot: false, severe: false, reason: undefined },
    info: 'an idle container is not hot',
  },
  {
    fn: () => pressureVerdict({ source: 'psi', cpuSome10: PSI_HOT }),
    expect: (v: { hot: boolean; severe: boolean }) => v.hot === true && v.severe === false,
    info: `cpu stall at ${PSI_HOT}% is hot`,
  },
  {
    fn: () => pressureVerdict({ source: 'psi', cpuSome10: PSI_SEVERE }),
    expect: (v: { hot: boolean; severe: boolean }) => v.hot === true && v.severe === true,
    info: `cpu stall at ${PSI_SEVERE}% is severe`,
  },
  {
    fn: () => pressureVerdict({ source: 'psi', memSome10: 40 }),
    expect: (v: { hot: boolean; reason?: string }) =>
      v.hot === true && !!v.reason?.includes('memory'),
    info: 'memory pressure names itself in the reason',
  },
  {
    fn: () => pressureVerdict({ source: 'cpu.stat', throttledRatio: 0.6 }),
    expect: (v: { severe: boolean }) => v.severe === true,
    info: 'heavy CFS throttling is severe',
  },
  {
    fn: () => pressureVerdict({ source: 'psi', memAnonRatio: MEM_ANON_RATIO_CRITICAL }),
    expect: (v: { severe: boolean }) => v.severe === true,
    info: 'anon memory at the critical ratio is severe',
  },
  {
    fn: () => pressureVerdict({ source: 'loadavg', load1: 32 }),
    expect: { hot: false, severe: false, reason: undefined },
    info: 'a host load average alone never makes a container hot (it is not namespaced)',
  },

  // ---- computeLimitFromPressure ----
  {
    fn: () => computeLimitFromPressure(4, { source: 'psi', cpuSome10: 0 }),
    expect: 4,
    info: 'no pressure => the configured limit is untouched',
  },
  {
    fn: () => computeLimitFromPressure(4, { source: 'psi', cpuSome10: PSI_HOT }),
    expect: 2,
    info: 'moderate stall halves the pool',
  },
  {
    fn: () => computeLimitFromPressure(4, { source: 'psi', cpuSome10: PSI_SEVERE }),
    expect: 1,
    info: 'severe stall drops to a single worker',
  },
  {
    fn: () => computeLimitFromPressure(4, { source: 'psi', cpuSome10: 1, ioSome10: PSI_SEVERE }),
    expect: 1,
    info: 'the worst resource wins (io stall here)',
  },
  {
    fn: () => computeLimitFromPressure(1, { source: 'psi', cpuSome10: PSI_SEVERE }),
    expect: 1,
    info: 'never drops below one worker',
  },

  // ---- createThrottleSampler ----
  {
    fn: async () => {
      // 10 ms of throttling inside a ~100 ms window
      let usec = 1_000_000
      const read: Reader = p => (p === `${ROOT}/cpu.stat` ? `throttled_usec ${usec}\n` : undefined)
      const sampler = createThrottleSampler(read)
      sampler.sample() // baseline
      await sleep(100)
      usec += 10_000
      const ratio = sampler.sample().throttledRatio
      return {
        isRatio: typeof ratio === 'number',
        plausible: typeof ratio === 'number' && ratio > 0 && ratio <= 1,
      }
    },
    expect: (v: { isRatio: boolean; plausible: boolean }) => v.isRatio && v.plausible,
    info: 'the throttle sampler reports a per-interval delta, not the lifetime total',
  },
] satisfies Test[]

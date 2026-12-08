import type { Reader } from '#lib/system/cgroup.js'
import type { Test } from '#src/types.js'

import { detectResources } from '#lib/system/resources.js'

const MB = 1024 * 1024
const GB = 1024 * MB

/**
 * Fixture reader: serves the given paths, undefined for everything else.
 * Detection is pure I/O-behind-a-function precisely so it can be tested
 * without a container.
 */
const fixtures =
  (files: Record<string, string>): Reader =>
  p =>
    files[p]

const V2 = '/sys/fs/cgroup'
const V1 = '/sys/fs/cgroup'

export default [
  {
    fn: () => {
      // host cgroup v2 with no limits: everything unlimited
      const sys = detectResources(
        fixtures({
          [`${V2}/cpu.max`]: 'max 100000',
          [`${V2}/memory.max`]: 'max',
          [`${V2}/memory.stat`]: 'anon 12345\n',
        }),
      )
      return {
        version: sys.cgroupVersion,
        limited: sys.limited,
        quota: sys.cpus.quota,
        limit: sys.memory.limit,
        effective: sys.cpus.effective,
      }
    },
    expect: (v: {
      version: number
      limited: boolean
      quota: number | undefined
      limit: number | undefined
      effective: number
    }) =>
      v.version === 2 &&
      v.limited === false &&
      v.quota === undefined &&
      v.limit === undefined &&
      v.effective >= 1,
    info: 'cgroup v2 with no limits leaves the host CPU count alone',
  },
  {
    fn: () => {
      // the CI case: 1 CPU quota on a many-core host
      const sys = detectResources(
        fixtures({
          [`${V2}/cpu.max`]: '100000 100000',
          [`${V2}/memory.max`]: 'max',
        }),
      )
      return {
        quota: sys.cpus.quota,
        raw: sys.cpus.raw,
        effective: sys.cpus.effective,
        limited: sys.limited,
      }
    },
    expect: (v: { quota: number; raw: number; effective: number; limited: boolean }) =>
      v.quota === 1 && v.raw === 1 && v.effective === 1 && v.limited === true,
    info: 'a 1-CPU quota wins over the host affinity mask',
  },
  {
    fn: () => {
      const sys = detectResources(
        fixtures({ [`${V2}/cpu.max`]: '150000 100000', [`${V2}/memory.max`]: 'max' }),
      )
      return { raw: sys.cpus.raw, effective: sys.cpus.effective }
    },
    expect: (v: { raw: number; effective: number }) => v.raw === 1.5 && v.effective === 1,
    info: 'fractional quota: floor for the integer count (workers never oversubscribe)',
  },
  {
    fn: () => {
      const sys = detectResources(
        fixtures({
          [`${V2}/cpu.max`]: 'max 100000',
          [`${V2}/cpuset.cpus.effective`]: '0-3,8',
          [`${V2}/memory.max`]: 'max',
        }),
      )
      return { cpuset: sys.cpus.cpuset, effective: sys.cpus.effective }
    },
    expect: (v: { cpuset: number; effective: number }) => v.cpuset === 5 && v.effective === 5,
    info: 'cpuset mask counts as a CPU limit',
  },
  {
    fn: () => {
      const sys = detectResources(
        fixtures({
          [`${V2}/cpu.max`]: 'max 100000',
          [`${V2}/memory.max`]: String(2 * GB),
          [`${V2}/memory.stat`]: 'anon 700000000\nfile 100000000\n',
        }),
      )
      return { limit: sys.memory.limit, anon: sys.memory.anon, limited: sys.limited }
    },
    expect: (v: { limit: number; anon: number; limited: boolean }) =>
      v.limit === 2 * GB && v.anon === 700000000 && v.limited === true,
    info: 'memory.max + memory.stat anon are read (anon, not the cache-inflated current)',
  },
  {
    fn: () => {
      const sys = detectResources(
        fixtures({
          [`${V1}/cpu/cpu.cfs_quota_us`]: '100000',
          [`${V1}/cpu/cpu.cfs_period_us`]: '100000',
          [`${V1}/memory/memory.limit_in_bytes`]: String(GB),
        }),
      )
      return { version: sys.cgroupVersion, quota: sys.cpus.quota, limit: sys.memory.limit }
    },
    expect: (v: { version: number; quota: number; limit: number }) =>
      v.version === 1 && v.quota === 1 && v.limit === GB,
    info: 'cgroup v1 layout is detected and parsed',
  },
  {
    fn: () => {
      // nested cgroup: the mount root has no controllers, /proc/self/cgroup names the path
      const sys = detectResources(
        fixtures({
          '/proc/self/cgroup': '0::/kubepods/besteffort/podabc\n',
          [`${V2}/kubepods/besteffort/podabc/cpu.max`]: '50000 100000',
          [`${V2}/kubepods/besteffort/podabc/memory.max`]: 'max',
        }),
      )
      return { root: sys.cgroupRoot, quota: sys.cpus.quota }
    },
    expect: (v: { root: string | null; quota: number }) =>
      v.root === `${V2}/kubepods/besteffort/podabc` && v.quota === 0.5,
    info: 'nested cgroup path from /proc/self/cgroup is followed (k8s cgroupfs)',
  },
  {
    fn: () => {
      // a throwing reader must never break detection
      const sys = detectResources(() => {
        throw new Error('EIO')
      })
      return { version: sys.cgroupVersion, effective: sys.cpus.effective }
    },
    expect: (v: { version: number; effective: number }) => v.version === 0 && v.effective >= 1,
    info: 'a reader that throws degrades to "host resources", never crashes',
  },
  {
    fn: () => detectResources(fixtures({})).cgroupVersion,
    expect: 0,
    info: 'no cgroup files (bare metal / macOS / Windows) => version 0',
  },
] satisfies Test[]

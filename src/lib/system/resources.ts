/**
 * Container-aware CPU/memory detection.
 *
 * Why this exists: Node reports HOST resources inside a container.
 * `os.availableParallelism()` reflects the CPU *affinity mask*, not a cgroup
 * quota, and `os.loadavg()` reads the host's /proc/loadavg - neither is
 * namespaced by Docker's `--cpus` / `--memory`. A runner limited to one CPU on
 * a 32-core host therefore looks like an idle 32-core machine, and every
 * auto-tuned knob (worker count, import concurrency, wall-clock budgets) is
 * sized for a machine that does not exist.
 *
 * This module reads the cgroup files that DO describe the container and
 * reduces them to a single conservative CPU count plus a memory limit. It is
 * deliberately dependency-free, side-effect free at import time, and memoized:
 * it is imported by the loader thread and by every test file.
 */

import os from 'node:os'

import fs from '@magic/fs'
import is from '@magic/types'

import {
  type Reader,
  parseCfsQuotaV1,
  parseCpuMaxV2,
  parseCpusetMask,
  parseMemoryLimitV1,
  parseMemoryMaxV2,
  parseMemoryStat,
} from './cgroup.js'

/** Read a file, swallowing every error: a missing cgroup file is normal. */
const readFileOrUndefined: Reader = p => {
  try {
    return fs.readFileSync(p, 'utf-8')
  } catch {
    return undefined
  }
}

export interface CpuInfo {
  /** os.availableParallelism(): the affinity mask (host count inside a container) */
  affinity: number
  /** cgroup CPU quota in whole-CPU equivalents (0.5 = half a core), undefined when unlimited */
  quota: number | undefined
  /** CPUs in the cgroup cpuset mask, undefined when unset */
  cpuset: number | undefined
  /** min(affinity, quota, cpuset), fractional - floor for worker counts, ceil for concurrency */
  raw: number
  /** Math.max(1, floor(raw)) - the conservative integer count */
  effective: number
}

export interface MemoryInfo {
  /** hard limit in bytes (cgroup memory.max / memory.limit_in_bytes), undefined when unlimited */
  limit: number | undefined
  /** os.totalmem() (host total inside a container) */
  total: number
  /** anonymous memory currently used (memory.stat anon), undefined when unavailable */
  anon: number | undefined
}

export interface SystemResources {
  /** 2 = cgroup v2, 1 = cgroup v1, 0 = no cgroup controller found (bare metal, macOS, Windows) */
  cgroupVersion: 0 | 1 | 2
  /** the cgroup directory that was read (for the banner / bug reports) */
  cgroupRoot: string | null
  /** true when at least one resource limit is actually enforced */
  limited: boolean
  cpus: CpuInfo
  memory: MemoryInfo
}

/** Default cgroup mount point. */
const DEFAULT_ROOT = '/sys/fs/cgroup'

/**
 * Resolve the cgroup root to read.
 *
 * Order:
 *  1. MAGIC_TEST_CGROUP_ROOT - explicit override (tests, and debugging a
 *     runner whose cgroup layout differs from the defaults)
 *  2. <mount>/cpu.max etc. - the common case (cgroup namespace == container)
 *  3. the path named in /proc/self/cgroup below the mount - nested cgroups
 *     without a private namespace (k8s with cgroupfs, some runners)
 */
const resolveCgroupRoot = (read: Reader, mount = DEFAULT_ROOT): string | null => {
  const override = process.env.MAGIC_TEST_CGROUP_ROOT
  if (override) {
    return override
  }

  const candidates: string[] = [mount]

  const procSelf = read('/proc/self/cgroup')
  if (is.str(procSelf)) {
    // v2: "0::/some/path"   v1: "N:cpu,cpuacct:/some/path"
    for (const line of procSelf.split('\n')) {
      const parts = line.split(':')
      const rel = parts[parts.length - 1]
      if (rel && rel !== '/' && rel.startsWith('/')) {
        candidates.push(`${mount}${rel}`)
      }
    }
  }

  for (const candidate of candidates) {
    if (
      read(`${candidate}/cpu.max`) !== undefined ||
      read(`${candidate}/memory.max`) !== undefined
    ) {
      return candidate
    }
  }

  // v1 layout: controllers live in subdirectories
  for (const candidate of candidates) {
    if (read(`${candidate}/cpu/cpu.cfs_quota_us`) !== undefined) {
      return candidate
    }
  }

  return null
}

const detectCgroupVersion = (root: string | null, read: Reader): 0 | 1 | 2 => {
  if (!root) {
    return 0
  }
  if (read(`${root}/cpu.max`) !== undefined || read(`${root}/memory.max`) !== undefined) {
    return 2
  }
  if (read(`${root}/cpu/cpu.cfs_quota_us`) !== undefined) {
    return 1
  }
  return 0
}

/**
 * Detect the resources actually available to THIS process.
 *
 * `read` is injectable for tests; the default reads the real filesystem and
 * never throws. Result should be memoized by the caller (see index.ts).
 */
export const detectResources = (read: Reader = readFileOrUndefined): SystemResources => {
  // Never let a reader blow up detection: this module is imported by the loader
  // thread, the collector and every worker, and a missing/unreadable cgroup file
  // is the normal case (bare metal, macOS, Windows, hardened sandboxes).
  const safe: Reader = p => {
    try {
      return read(p)
    } catch {
      return undefined
    }
  }

  const root = resolveCgroupRoot(safe)
  const version = detectCgroupVersion(root, safe)

  let quota: number | undefined
  let cpuset: number | undefined
  let limit: number | undefined
  let anon: number | undefined

  if (root && version !== 0) {
    if (version === 2) {
      quota = parseCpuMaxV2(safe(`${root}/cpu.max`))
      cpuset = parseCpusetMask(safe(`${root}/cpuset.cpus.effective`))
      limit = parseMemoryMaxV2(safe(`${root}/memory.max`))
      anon = parseMemoryStat(safe(`${root}/memory.stat`), 'anon')
    } else {
      quota = parseCfsQuotaV1(
        safe(`${root}/cpu/cpu.cfs_quota_us`),
        safe(`${root}/cpu/cpu.cfs_period_us`),
      )
      cpuset = parseCpusetMask(safe(`${root}/cpuset/cpuset.cpus`))
      limit = parseMemoryLimitV1(safe(`${root}/memory/memory.limit_in_bytes`))
      anon = parseMemoryStat(safe(`${root}/memory/memory.stat`), 'anon')
    }
  }

  const affinity = Math.max(1, os.availableParallelism())

  // The binding constraint wins. Keep the fractional value: worker counts floor
  // it (never over-subscribe a quota we cannot honour), import concurrency
  // ceils it (queueing an import is cheaper than stalling the suite).
  const candidates = [affinity, quota, cpuset].filter(
    (v): v is number => is.number(v) && v > 0,
  )
  const raw = candidates.length > 0 ? Math.min(...candidates) : affinity

  return {
    cgroupVersion: version,
    cgroupRoot: root,
    limited: quota !== undefined || cpuset !== undefined || limit !== undefined,
    cpus: {
      affinity,
      quota,
      cpuset,
      raw,
      effective: Math.max(1, Math.floor(raw)),
    },
    memory: {
      limit,
      total: os.totalmem(),
      anon,
    },
  }
}

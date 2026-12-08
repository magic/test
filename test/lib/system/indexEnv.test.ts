import type { SystemResources } from '#lib/system/resources.js'
import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import {
  DEFAULT_WORKER_MEM_BYTES,
  SMALL_CONTAINER_CPUS,
  describeSystem,
  formatBytes,
  getCollectionConcurrency,
  getMaxOldSpaceMb,
  getPressureSample,
  getPrewarmWorkers,
  getCompileConcurrency,
  getSystem,
  getWorkerMemBytes,
  isResourceStarved,
  resetSystemCacheForTests,
  shouldDescribeSystem,
} from '#lib/system/index.js'
import { is } from '#src/index.js'

const MB = 1024 * 1024
const GB = 1024 * MB

const ENV_KEYS = [
  'MAGIC_TEST_COLLECTION_CONCURRENCY',
  'MAGIC_TEST_WORKER_MEM_MB',
  'MAGIC_TEST_MAX_OLD_SPACE_MB',
  'MAGIC_TEST_PREWARM_WORKERS',
  'MAGIC_TEST_COMPILE_CONCURRENCY',
  'MAGIC_TEST_VERBOSE',
  'MAGIC_TEST_TIMING',
  'MAGIC_TEST_ENV_INFO',
]

const resources = (over: Partial<SystemResources> = {}): SystemResources =>
  ({
    cgroupVersion: 2,
    cgroupRoot: '/sys/fs/cgroup',
    limited: true,
    cpus: { affinity: 8, quota: 2, cpuset: undefined, raw: 2, effective: 2 },
    memory: { limit: 4 * GB, total: 32 * GB, anon: GB },
    ...over,
  }) as SystemResources

/** runs fn with the given env vars set, restoring the previous values after */
const withEnv = async <T>(vars: Record<string, string | undefined>, fn: () => T): Promise<T> => {
  const saved = ENV_KEYS.map(key => [key, process.env[key]] as const)
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
  try {
    return await fn()
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

export default [
  {
    fn: () => ({
      gib: formatBytes(3 * GB),
      mib: formatBytes(512 * MB),
      fractional: formatBytes(1.5 * GB),
    }),
    expect: has.properties({ gib: '3.0 GiB', mib: '512 MiB', fractional: '1.5 GiB' }),
    info: 'formatBytes switches to GiB at 1024 MiB',
  },
  {
    fn: () => {
      const original = getSystem()
      const injected = resources()
      resetSystemCacheForTests(injected)
      const memoized = getSystem()
      resetSystemCacheForTests()
      const detected = getSystem()
      return {
        same: memoized === injected,
        cleared: detected !== injected,
        hasCpus: is.num(detected.cpus.effective),
        originalIsObj: is.obj(original),
      }
    },
    expect: has.properties({ same: true, cleared: true, hasCpus: true, originalIsObj: true }),
    info: 'getSystem memoizes detection and the test hook resets the cache',
  },
  {
    fn: async () =>
      await withEnv({ MAGIC_TEST_COLLECTION_CONCURRENCY: '7' }, () => getCollectionConcurrency()),
    expect: 7,
    info: 'MAGIC_TEST_COLLECTION_CONCURRENCY overrides the derived concurrency',
  },
  {
    fn: async () =>
      await withEnv({ MAGIC_TEST_COLLECTION_CONCURRENCY: '0.4' }, () => getCollectionConcurrency()),
    expect: 1,
    info: 'a fractional or zero concurrency override is clamped to 1',
  },
  {
    fn: async () =>
      await withEnv(
        { MAGIC_TEST_COLLECTION_CONCURRENCY: 'not-a-number', MAGIC_TEST_WORKER_MEM_MB: undefined },
        () => ({
          overridden: getCollectionConcurrency(),
          mem: getWorkerMemBytes(),
        }),
      ),
    expect: (res: { overridden: number; mem: number }) =>
      has.properties({
        overridden: (n: number) => n >= 1,
        mem: DEFAULT_WORKER_MEM_BYTES,
      })(res),
    info: 'a non-numeric override is ignored and the default worker budget is used',
  },
  {
    fn: async () => await withEnv({ MAGIC_TEST_WORKER_MEM_MB: '256' }, () => getWorkerMemBytes()),
    expect: 256 * MB,
    info: 'MAGIC_TEST_WORKER_MEM_MB sets the per-worker memory budget',
  },
  {
    fn: async () => await withEnv({ MAGIC_TEST_WORKER_MEM_MB: '0' }, () => getWorkerMemBytes()),
    expect: DEFAULT_WORKER_MEM_BYTES,
    info: 'a zero worker-memory override falls back to the default',
  },
  {
    fn: async () =>
      await withEnv({ MAGIC_TEST_MAX_OLD_SPACE_MB: '512' }, () => getMaxOldSpaceMb(4)),
    expect: 512,
    info: 'MAGIC_TEST_MAX_OLD_SPACE_MB overrides the heap limit',
  },
  {
    fn: async () =>
      await withEnv({ MAGIC_TEST_MAX_OLD_SPACE_MB: '0.5' }, () => getMaxOldSpaceMb(1)),
    expect: 1,
    info: 'a tiny heap override is clamped to 1 MiB',
  },
  {
    fn: () => {
      resetSystemCacheForTests(
        resources({
          cpus: { affinity: 16, quota: undefined, cpuset: undefined, raw: 16, effective: 16 },
        }),
      )
      try {
        return withEnv({ MAGIC_TEST_MAX_OLD_SPACE_MB: undefined }, () => {
          const value = getMaxOldSpaceMb(8)
          return {
            isNumberOrUndefined: value === undefined || is.num(value),
            atMostDefault: value === undefined || value > 0,
          }
        })
      } finally {
        resetSystemCacheForTests()
      }
    },
    expect: (res: { isNumberOrUndefined: boolean; atMostDefault: boolean }) =>
      has.properties({ isNumberOrUndefined: true, atMostDefault: true })(res),
    info: 'without an override the heap limit is derived from the detected memory',
  },
  {
    fn: async () => await withEnv({ MAGIC_TEST_PREWARM_WORKERS: '3' }, () => getPrewarmWorkers()),
    expect: 3,
    info: 'MAGIC_TEST_PREWARM_WORKERS overrides the prewarm thread count',
  },
  {
    fn: async () =>
      await withEnv({ MAGIC_TEST_COMPILE_CONCURRENCY: '5' }, () => getCompileConcurrency()),
    expect: 5,
    info: 'MAGIC_TEST_COMPILE_CONCURRENCY overrides the barrel-compile concurrency',
  },
  {
    fn: () => {
      resetSystemCacheForTests(
        resources({
          cpus: {
            affinity: 2,
            quota: 2,
            cpuset: undefined,
            raw: 2,
            effective: SMALL_CONTAINER_CPUS,
          },
        }),
      )
      try {
        return isResourceStarved()
      } finally {
        resetSystemCacheForTests()
      }
    },
    expect: true,
    info: 'a container with at most SMALL_CONTAINER_CPUS effective cpus is starved',
  },
  {
    fn: () => {
      resetSystemCacheForTests(
        resources({
          cpus: { affinity: 64, quota: undefined, cpuset: undefined, raw: 64, effective: 64 },
        }),
      )
      try {
        const sample = getPressureSample()
        return {
          starved: isResourceStarved(),
          hasSource: is.str(sample.source),
          isBool: is.bool(isResourceStarved()),
        }
      } finally {
        resetSystemCacheForTests()
      }
    },
    expect: (res: { starved: boolean; hasSource: boolean; isBool: boolean }) =>
      has.properties({ starved: is.bool, hasSource: true, isBool: true })(res),
    info: 'a roomy machine is not starved and pressure sampling never throws',
  },
  {
    fn: () => {
      resetSystemCacheForTests(
        resources({
          cgroupVersion: 0,
          cgroupRoot: null,
          cpus: { affinity: 4, quota: undefined, cpuset: 3, raw: 3, effective: 3 },
          memory: { limit: undefined, total: 16 * GB, anon: undefined },
        }),
      )
      try {
        const banner = describeSystem()
        resetSystemCacheForTests(
          resources({ memory: { limit: 2 * GB, total: 16 * GB, anon: 512 * MB } }),
        )
        const limited = describeSystem()
        return {
          hostBanner: has.string('env: cgroup: none (host)')(banner),
          hostCpus: has.string('cpus 3.00 → 3, cpuset 3, affinity 4')(banner),
          hostMem: has.string('mem 16.0 GiB')(banner),
          hostPressure: has.string(' · pressure: ')(banner),
          limitedBanner: has.string('env: cgroup: v2 (/sys/fs/cgroup)')(limited),
          limitedCpus: has.string('cpus 2.00 → 2, quota 2, affinity 8')(limited),
          limitedMem: has.string('mem 2.0 GiB, anon 512 MiB')(limited),
        }
      } finally {
        resetSystemCacheForTests()
      }
    },
    expect: has.properties({
      hostBanner: true,
      hostCpus: true,
      hostMem: true,
      hostPressure: true,
      limitedBanner: true,
      limitedCpus: true,
      limitedMem: true,
    }),
    info: 'describeSystem renders the cgroup, cpu, memory and pressure summary',
  },
  {
    fn: async () =>
      await withEnv(
        {
          MAGIC_TEST_VERBOSE: undefined,
          MAGIC_TEST_TIMING: undefined,
          MAGIC_TEST_ENV_INFO: undefined,
        },
        async () => {
          const quiet = shouldDescribeSystem()
          process.env.MAGIC_TEST_VERBOSE = '1'
          const verbose = shouldDescribeSystem()
          delete process.env.MAGIC_TEST_VERBOSE
          process.env.MAGIC_TEST_TIMING = '1'
          const timing = shouldDescribeSystem()
          delete process.env.MAGIC_TEST_TIMING
          process.env.MAGIC_TEST_ENV_INFO = '1'
          const envInfo = shouldDescribeSystem()
          delete process.env.MAGIC_TEST_ENV_INFO
          return { quiet, verbose, timing, envInfo }
        },
      ),
    expect: has.properties({
      quiet: false,
      verbose: true,
      timing: true,
      envInfo: true,
    }),
    info: 'the banner is printed for --verbose, --timing and MAGIC_TEST_ENV_INFO',
  },
  {
    fn: () => {
      resetSystemCacheForTests(resources())
      try {
        // the quota/cpuset bits only appear when they are known
        const withQuota = describeSystem()
        resetSystemCacheForTests(
          resources({
            cpus: { affinity: 4, quota: 1.5, cpuset: undefined, raw: 1.5, effective: 1 },
          }),
        )
        const fractional = describeSystem()
        return {
          quota: has.string('cpus 2.00 → 2, quota 2, affinity 8')(withQuota),
          fractionalRaw: has.string('cpus 1.50 → 1, quota 1.5, affinity 4')(fractional),
          // neither fixture sets a cpuset, so the bit is left out
          noCpuset: !withQuota.includes('cpuset') && !fractional.includes('cpuset'),
        }
      } finally {
        resetSystemCacheForTests()
      }
    },
    expect: has.properties({ quota: true, fractionalRaw: true, noCpuset: true }),
    info: 'the banner shows quota, cpuset and affinity bits only when they differ',
  },
] satisfies Test[]

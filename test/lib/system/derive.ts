import type { Test } from '#src/types.js'

import {
  DEFAULT_WORKER_MEM_BYTES,
  deriveCollectionConcurrency,
  deriveMaxOldSpaceMb,
  deriveParallelMapConcurrency,
  derivePrewarmWorkers,
  deriveWorkerLimit,
} from '#lib/system/derive.js'

const MB = 1024 * 1024
const GB = 1024 * MB

export default [
  // ---- collection concurrency (ceil: queueing an import beats serializing it) ----
  {
    fn: () => deriveCollectionConcurrency(1),
    expect: 4,
    info: '1 cpu => the floor of 4 (never below)',
  },
  {
    fn: () => deriveCollectionConcurrency(1.5),
    expect: 8,
    info: '1.5 cpus ceils to 2 => 8 concurrent imports',
  },
  {
    fn: () => deriveCollectionConcurrency(4),
    expect: 16,
    info: '4 cpus => 16',
  },
  {
    fn: () => deriveCollectionConcurrency(16),
    expect: 50,
    info: '16 cpus => clamped to the historical 50 (no regression on workstations)',
  },
  {
    fn: () => deriveCollectionConcurrency(0),
    expect: 4,
    info: 'nonsense input still yields the floor',
  },

  // ---- worker limit (floor: never oversubscribe a quota) ----
  {
    fn: () => deriveWorkerLimit({ cpus: 1, memoryLimit: undefined, cap: 4 }),
    expect: 1,
    info: '1 cpu => a single worker (the container case that used to get 4-6)',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 1.9, memoryLimit: undefined, cap: 4 }),
    expect: 1,
    info: 'fractional cpus floor before the worker math',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 4, memoryLimit: undefined, cap: 4 }),
    expect: 2,
    info: '4 cpus => cores - 2, as before',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 16, memoryLimit: undefined, cap: 4 }),
    expect: 4,
    info: '16 cpus => the stock cap (no regression on workstations)',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 16, memoryLimit: 2 * GB, cap: 4 }),
    expect: 3,
    info: '2 GiB limit => 3 workers (75% of the limit / 512 MiB per worker)',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 16, memoryLimit: 1024 * MB, cap: 4 }),
    expect: 1,
    info: '1 GiB limit => a single worker',
  },
  {
    fn: () =>
      deriveWorkerLimit({
        cpus: 16,
        memoryLimit: 64 * GB,
        cap: 4,
        workerMemBytes: DEFAULT_WORKER_MEM_BYTES,
      }),
    expect: 4,
    info: 'a huge limit never becomes the binding constraint',
  },
  {
    fn: () => deriveWorkerLimit({ cpus: 16, memoryLimit: undefined, cap: 0 }),
    expect: 1,
    info: 'cap 0 is nonsense and clamps to 1',
  },

  // ---- prewarm threads ----
  {
    fn: () => derivePrewarmWorkers(1),
    expect: 1,
    info: '1 cpu => one prewarm thread (4 used to starve the compile they warm)',
  },
  {
    fn: () => derivePrewarmWorkers(4),
    expect: 2,
    info: '4 cpus => 2 threads',
  },
  {
    fn: () => derivePrewarmWorkers(16),
    expect: 4,
    info: '16 cpus => the stock 4',
  },

  // ---- svelte compile parallelism ----
  {
    fn: () => deriveParallelMapConcurrency(1),
    expect: 1,
    info: '1 cpu => single compile at a time',
  },
  {
    fn: () => deriveParallelMapConcurrency(16),
    expect: 5,
    info: '16 cpus => the stock 5',
  },

  // ---- heap guard ----
  {
    fn: () => deriveMaxOldSpaceMb({ memoryLimit: undefined, isolates: 2, nodeDefaultMb: 4096 }),
    expect: undefined,
    info: "no memory limit => leave Node's default alone",
  },
  {
    fn: () => deriveMaxOldSpaceMb({ memoryLimit: 2 * GB, isolates: 1, nodeDefaultMb: 4096 }),
    expect: 1536,
    info: '2 GiB limit, one isolate => 75% of the limit in MiB',
  },
  {
    fn: () => deriveMaxOldSpaceMb({ memoryLimit: 2 * GB, isolates: 4, nodeDefaultMb: 4096 }),
    expect: 384,
    info: 'the flag is per isolate, so the budget is divided by the isolate count',
  },
  {
    fn: () => deriveMaxOldSpaceMb({ memoryLimit: 64 * GB, isolates: 1, nodeDefaultMb: 4096 }),
    expect: 4096,
    info: "never RAISES Node's default",
  },
  {
    fn: () => deriveMaxOldSpaceMb({ memoryLimit: 128 * MB, isolates: 1, nodeDefaultMb: 4096 }),
    expect: undefined,
    info: 'a value below the 256 MiB floor is useless and skipped',
  },
] satisfies Test[]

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
import { type Reader, type PsiValues } from './cgroup.js'
import { type PressureSample } from './pressure.js'
import { type SystemResources } from './resources.js'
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
/** Below this many effective CPUs the stock wall-clock budgets are too tight. */
export declare const SMALL_CONTAINER_CPUS = 2
/**
 * Detect system resources once per process. Detection costs a handful of small
 * file reads; every worker thread pays it once.
 */
export declare const getSystem: () => SystemResources
/** Test hook: drop the memoized detection (next call re-reads). */
export declare const resetSystemCacheForTests: (resources?: SystemResources) => void
export declare const formatBytes: (bytes: number) => string
/**
 * Test-file import concurrency for the collection walk, honouring
 * MAGIC_TEST_COLLECTION_CONCURRENCY. Sized from the EFFECTIVE (container-aware)
 * CPU count - ceil'ed, since queueing an import is cheaper than serializing it.
 */
export declare const getCollectionConcurrency: () => number
/** Per-worker memory budget for the auto worker cap (MAGIC_TEST_WORKER_MEM_MB). */
export declare const getWorkerMemBytes: () => number
/**
 * `--max-old-space-size` for the child, or undefined when it should not be set.
 * Only ever LOWERs Node's default (see derive.ts).
 */
export declare const getMaxOldSpaceMb: (isolates: number) => number | undefined
/** Prewarm thread count (MAGIC_TEST_PREWARM_WORKERS wins). */
export declare const getPrewarmWorkers: () => number
/** Svelte barrel-compile concurrency (MAGIC_TEST_COMPILE_CONCURRENCY wins). */
export declare const getCompileConcurrency: () => number
/**
 * Whether wall-clock budgets should be raised for this machine: a tiny
 * container (stock 30 s budgets are sized for a workstation) or a container
 * that is measurably stalled right now.
 */
export declare const isResourceStarved: () => boolean
/**
 * One pressure sample including the memory-anon ratio. This is the sample ALL
 * decisions use (budgets, adaptive pool limit, banner): it carries the
 * per-interval throttle delta, not the container-lifetime cumulative value.
 */
export declare const getPressureSample: () => PressureSample
/**
 * One-line environment summary for logs and bug reports. Printed with
 * --verbose / --timing / MAGIC_TEST_ENV_INFO=1, and always included in the
 * collection-failure message so a CI log alone is enough to debug it.
 */
export declare const describeSystem: () => string
/** True when the verbose/banner output should be printed. */
export declare const shouldDescribeSystem: () => boolean

/**
 * Pure cgroup v1/v2 parsers.
 *
 * Every function here is a pure string parser with no I/O and no globals:
 * detection lives in resources.ts, which injects the file reader. Keeping the
 * parsing free of side effects is what makes the container-detection logic
 * testable without a container - the test suite feeds it fixture strings.
 *
 * All "limit" parsers return `undefined` for "no limit" (cgroup's `max`,
 * `-1`, or the kernel's page-counter sentinel) rather than 0 or Infinity, so
 * callers can tell "unlimited" from "zero" without sentinel arithmetic.
 */
/**
 * Minimal file reader: returns the file content or undefined when the file is
 * missing/unreadable. Injected so every consumer can be driven by fixtures.
 */
export type Reader = (path: string) => string | undefined
/**
 * cgroup v2 `cpu.max`: "<quota|max> <period>".
 * "max 100000" is unlimited. Returns whole-CPU-equivalents (0.5 for half a
 * core) or undefined when unlimited/unparsable.
 */
export declare const parseCpuMaxV2: (raw: string | undefined) => number | undefined
/**
 * cgroup v1 `cpu.cfs_quota_us` + `cpu.cfs_period_us`. A quota of -1 (the
 * common "unlimited" value) yields undefined.
 */
export declare const parseCfsQuotaV1: (
  quota: string | undefined,
  period: string | undefined,
) => number | undefined
/**
 * Count the CPUs in a cpuset mask: "0-3,8" -> 5, "0,1" -> 2.
 * Returns undefined for empty/`max`/malformed input.
 */
export declare const parseCpusetMask: (raw: string | undefined) => number | undefined
/**
 * cgroup v2 `memory.max`: bytes, or `max` when unlimited.
 */
export declare const parseMemoryMaxV2: (raw: string | undefined) => number | undefined
/**
 * cgroup v1 `memory.limit_in_bytes`. The kernel writes a page-counter
 * sentinel (~9.2e18) for "no limit"; anything at or above 2^62 is treated as
 * unlimited so a misparsed sentinel can never become a 8-EB limit.
 */
export declare const parseMemoryLimitV1: (raw: string | undefined) => number | undefined
/**
 * Read one numeric key out of `memory.stat` ("anon 12345\nfile 67890\n...").
 * `anon` is the number that matters for OOM risk: `memory.current` includes
 * reclaimable page cache, which reads high on a perfectly healthy run right
 * after an install or a few thousand compile writes.
 */
export declare const parseMemoryStat: (raw: string | undefined, key: string) => number | undefined
export interface PsiValues {
  avg10: number
  avg60: number
  avg300: number
}
/**
 * Parse one PSI (Pressure Stall Information) line, e.g.
 * "some avg10=12.34 avg60=5.00 avg300=1.00 total=123456".
 * The value is the percentage of time tasks were stalled - the container-safe
 * replacement for loadavg, which inside a container reports the HOST's load.
 */
export declare const parsePsiLine: (
  raw: string | undefined,
  level: 'some' | 'full',
) => PsiValues | undefined
/**
 * Parse a cgroup v2 `cpu.stat` key: `nr_throttled` (count) or `throttled_usec`
 * (microseconds of CFS bandwidth throttling). Throttling is the definitive
 * "the container is CPU-quota limited" signal - visible even when the quota is
 * generous enough that PSI stays quiet.
 */
export declare const parseCpuStat: (
  raw: string | undefined,
  key: 'nr_throttled' | 'throttled_usec',
) => number | undefined

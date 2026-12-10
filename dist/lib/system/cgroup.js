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
/** Kernel sentinel for "no memory limit" in cgroup v1 (PAGE_COUNTER_MAX). */
const V1_MEMORY_UNLIMITED = 9223372036854771712;
/**
 * cgroup v2 `cpu.max`: "<quota|max> <period>".
 * "max 100000" is unlimited. Returns whole-CPU-equivalents (0.5 for half a
 * core) or undefined when unlimited/unparsable.
 */
export const parseCpuMaxV2 = (raw) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const [quota, periodRaw] = raw.trim().split(/\s+/);
    if (!quota || quota === 'max') {
        return undefined;
    }
    const quotaValue = Number(quota);
    const period = Number(periodRaw);
    if (!Number.isFinite(quotaValue) || quotaValue <= 0) {
        return undefined;
    }
    if (!Number.isFinite(period) || period <= 0) {
        return undefined;
    }
    return quotaValue / period;
};
/**
 * cgroup v1 `cpu.cfs_quota_us` + `cpu.cfs_period_us`. A quota of -1 (the
 * common "unlimited" value) yields undefined.
 */
export const parseCfsQuotaV1 = (quota, period) => {
    if (typeof quota !== 'string' || typeof period !== 'string') {
        return undefined;
    }
    const quotaValue = Number(quota.trim());
    const periodValue = Number(period.trim());
    if (!Number.isFinite(quotaValue) || quotaValue <= 0) {
        // -1 == unlimited, 0 == nonsense
        return undefined;
    }
    if (!Number.isFinite(periodValue) || periodValue <= 0) {
        return undefined;
    }
    return quotaValue / periodValue;
};
/**
 * Count the CPUs in a cpuset mask: "0-3,8" -> 5, "0,1" -> 2.
 * Returns undefined for empty/`max`/malformed input.
 */
export const parseCpusetMask = (raw) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const value = raw.trim();
    if (!value || value === 'max') {
        return undefined;
    }
    let count = 0;
    for (const part of value.split(',')) {
        const range = /^(\d+)-(\d+)$/.exec(part);
        if (range) {
            const from = Number(range[1]);
            const to = Number(range[2]);
            if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) {
                return undefined;
            }
            count += to - from + 1;
            continue;
        }
        if (/^\d+$/.test(part)) {
            count += 1;
            continue;
        }
        return undefined;
    }
    return count > 0 ? count : undefined;
};
/**
 * cgroup v2 `memory.max`: bytes, or `max` when unlimited.
 */
export const parseMemoryMaxV2 = (raw) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const value = raw.trim();
    if (!value || value === 'max') {
        return undefined;
    }
    const bytes = Number(value);
    return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
};
/**
 * cgroup v1 `memory.limit_in_bytes`. The kernel writes a page-counter
 * sentinel (~9.2e18) for "no limit"; anything at or above 2^62 is treated as
 * unlimited so a misparsed sentinel can never become a 8-EB limit.
 */
export const parseMemoryLimitV1 = (raw) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const bytes = Number(raw.trim());
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return undefined;
    }
    if (bytes >= 2 ** 62 || bytes >= V1_MEMORY_UNLIMITED - 2 ** 21) {
        return undefined;
    }
    return bytes;
};
/**
 * Read one numeric key out of `memory.stat` ("anon 12345\nfile 67890\n...").
 * `anon` is the number that matters for OOM risk: `memory.current` includes
 * reclaimable page cache, which reads high on a perfectly healthy run right
 * after an install or a few thousand compile writes.
 */
export const parseMemoryStat = (raw, key) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const match = new RegExp(`^${key}\\s+(\\d+)`, 'm').exec(raw);
    if (!match) {
        return undefined;
    }
    const value = Number(match[1]);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
};
/**
 * Parse one PSI (Pressure Stall Information) line, e.g.
 * "some avg10=12.34 avg60=5.00 avg300=1.00 total=123456".
 * The value is the percentage of time tasks were stalled - the container-safe
 * replacement for loadavg, which inside a container reports the HOST's load.
 */
export const parsePsiLine = (raw, level) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const line = raw
        .split('\n')
        .map(l => l.trim())
        .find(l => l.startsWith(`${level} `));
    if (!line) {
        return undefined;
    }
    const pick = (name) => {
        const m = new RegExp(`${name}=([\\d.]+)`).exec(line);
        const value = m ? Number(m[1]) : NaN;
        return Number.isFinite(value) ? value : 0;
    };
    return { avg10: pick('avg10'), avg60: pick('avg60'), avg300: pick('avg300') };
};
/**
 * Parse a cgroup v2 `cpu.stat` key: `nr_throttled` (count) or `throttled_usec`
 * (microseconds of CFS bandwidth throttling). Throttling is the definitive
 * "the container is CPU-quota limited" signal - visible even when the quota is
 * generous enough that PSI stays quiet.
 */
export const parseCpuStat = (raw, key) => {
    if (typeof raw !== 'string') {
        return undefined;
    }
    const match = new RegExp(`^${key}\\s+(\\d+)`, 'm').exec(raw);
    if (!match) {
        return undefined;
    }
    const value = Number(match[1]);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
};
//# sourceMappingURL=cgroup.js.map
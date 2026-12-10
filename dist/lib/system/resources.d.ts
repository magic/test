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
import { type Reader } from './cgroup.js';
export interface CpuInfo {
    /** os.availableParallelism(): the affinity mask (host count inside a container) */
    affinity: number;
    /** cgroup CPU quota in whole-CPU equivalents (0.5 = half a core), undefined when unlimited */
    quota: number | undefined;
    /** CPUs in the cgroup cpuset mask, undefined when unset */
    cpuset: number | undefined;
    /** min(affinity, quota, cpuset), fractional - floor for worker counts, ceil for concurrency */
    raw: number;
    /** Math.max(1, floor(raw)) - the conservative integer count */
    effective: number;
}
export interface MemoryInfo {
    /** hard limit in bytes (cgroup memory.max / memory.limit_in_bytes), undefined when unlimited */
    limit: number | undefined;
    /** os.totalmem() (host total inside a container) */
    total: number;
    /** anonymous memory currently used (memory.stat anon), undefined when unavailable */
    anon: number | undefined;
}
export interface SystemResources {
    /** 2 = cgroup v2, 1 = cgroup v1, 0 = no cgroup controller found (bare metal, macOS, Windows) */
    cgroupVersion: 0 | 1 | 2;
    /** the cgroup directory that was read (for the banner / bug reports) */
    cgroupRoot: string | null;
    /** true when at least one resource limit is actually enforced */
    limited: boolean;
    cpus: CpuInfo;
    memory: MemoryInfo;
}
/**
 * Detect the resources actually available to THIS process.
 *
 * `read` is injectable for tests; the default reads the real filesystem and
 * never throws. Result should be memoized by the caller (see index.ts).
 */
export declare const detectResources: (read?: Reader) => SystemResources;

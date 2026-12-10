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
import { type Reader } from './cgroup.js';
/** PSI `some avg10` above this means the container is meaningfully stalled. */
export declare const PSI_HOT = 10;
/** …and above this it is badly stalled. */
export declare const PSI_SEVERE = 25;
/** Anonymous memory above this fraction of the limit is OOM territory. */
export declare const MEM_ANON_RATIO_WARN = 0.8;
export declare const MEM_ANON_RATIO_CRITICAL = 0.9;
/** Fraction of wall time spent CPU-throttled before we treat it as starvation. */
export declare const THROTTLE_RATIO_WARN = 0.25;
export declare const THROTTLE_RATIO_CRITICAL = 0.5;
export interface PressureSample {
    /** which signal produced this sample (drives the fallback chain) */
    source: 'psi' | 'cpu.stat' | 'loadavg' | 'none';
    /** PSI `some avg10` percentages, when cgroup v2 PSI is available */
    cpuSome10?: number;
    memSome10?: number;
    ioSome10?: number;
    /** fraction of the sampling interval lost to CFS throttling (delta based) */
    throttledRatio?: number;
    /** anon / memory.limit, when both are known */
    memAnonRatio?: number;
    /** os.loadavg()[0] - host load, only meaningful outside a container */
    load1?: number;
}
/**
 * Take one pressure sample. `read` is injectable for tests; the default never
 * throws. Cheap enough to call on the adaptive tick (a handful of small files).
 */
export declare const samplePressure: (read?: Reader) => PressureSample;
/**
 * Create a sampler that keeps a `cpu.stat` baseline so `throttledRatio`
 * reflects the time since the previous call rather than the container's whole
 * lifetime (a cumulative value would report "severely throttled" forever on a
 * long-running container). Returns undefined until the second call.
 */
export declare const createThrottleSampler: (read?: Reader) => {
    sample: () => PressureSample;
    reset: () => void;
};
export interface PressureVerdict {
    hot: boolean;
    severe: boolean;
    reason?: string;
}
/**
 * Is the container stalled right now? Pure decision over a sample so it can be
 * tested without a container.
 */
export declare const pressureVerdict: (sample: PressureSample) => PressureVerdict;
/**
 * Pressure-driven worker limit. Takes the MINIMUM across every signal that
 * fires, so the worst resource wins. Returns `configured` untouched when no
 * signal is hot - including on machines where no container signal exists at
 * all (source 'none'/'loadavg' carry no percentages).
 */
export declare const computeLimitFromPressure: (configured: number, sample: PressureSample) => number;

interface SourceEntry {
    /** Recorded for diagnostics and for saveManifest's newer-entry merge rule.
     *  NOT a validator: getCachedCompile decides on the hash alone. */
    mtime: number;
    size?: number;
    /** sha256 of the source bytes the artifact was compiled from. */
    hash: string;
}
/**
 * The identity of ONE specific version of a source file.
 *
 * `mtime`/`size` come from a stat taken BEFORE the bytes were read and `hash`
 * is the sha256 of exactly those bytes. That pairing is the whole point: an
 * entry may only ever describe the version whose compiled output it stands
 * for. Recording identity *after* the work instead (stat at record time) lets
 * any write that lands during the compile — an editor save, a `cp`, a
 * `git stash`/`pop`, a formatter, seconds of `processImports` — leave the
 * manifest describing the NEW file next to the OLD file's artifact. Such an
 * entry validates perfectly forever (its hash is the new content's, its
 * mtime/size are the new file's) and serves stale output on every later run.
 */
export interface SourceVersion {
    mtime: number;
    size: number;
    hash: string;
}
/**
 * Stat AND read a source in one step, returning both the bytes and the version
 * they came from. Statting first is deliberate: if the file changes between the
 * stat and the read, the recorded (mtime, size) pair no longer matches the file
 * on disk, so the next lookup misses and recompiles — a miss is always safe,
 * a stale hit is not.
 */
export declare const readSource: (filePath: string) => Promise<{
    source: string;
    version: SourceVersion;
}>;
interface CacheManifest {
    version: number;
    svelteVersion: string;
    /**
     * Fingerprint of the compile pipeline itself (see getPipelineStamp). The
     * compiled artifact is a function of the source AND of the pipeline that
     * produced it, so a pipeline change has to invalidate exactly like a svelte
     * upgrade does — otherwise every entry keeps validating (the source hashes
     * are untouched) and stale output is served forever.
     */
    pipeline?: string;
    sources: Record<string, SourceEntry>;
}
export declare const getCacheRelPath: (sourcePath: string) => string;
type StatsLike = {
    dev: number;
    ino: number;
    ctimeMs: number;
    mtimeMs: number;
    size: number;
};
/**
 * The version identity of a file on disk.
 *
 * NOTE: identity alone can never decide "unchanged": filesystems with coarse
 * timestamp granularity (ext4 updates ctime on a ~4ms tick) report an
 * identical identity across an mtime- and size-preserving rewrite (`cp -p`,
 * `rsync -a`, `touch -r`) that lands within one tick. Identity is a cheap
 * hint, never a verdict — only a content read settles it (see hashFile).
 */
export declare const fileIdentity: (stats: StatsLike) => string;
/**
 * SHA-256 of a source file's current bytes — recomputed on EVERY call.
 *
 * There is deliberately no (mtime, size, ctime, ino) memo: that pair is
 * exactly what an mtime-preserving rewrite reproduces, and on coarse-tick
 * filesystems even the ctime/ino pair can be identical across a rewrite
 * within one tick. A stale memo here would silently defeat the hash check in
 * getCachedCompile — the very check it exists to feed. The read is the cost
 * of soundness.
 */
export declare const hashFile: (filePath: string) => Promise<string>;
export declare const writeAtomic: (filePath: string, content: string) => Promise<void>;
/** The svelte version this process compiles with ('unknown' when unreadable). */
export declare const getInstalledSvelteVersion: () => Promise<string>;
/**
 * Content hash of the pipeline's own code.
 *
 * Content, not mtime: an install re-extracts every file with a fresh mtime, and
 * a stamp that moved on every `npm install` would wipe the compile cache CI
 * deliberately persists between jobs (MAGIC_TEST_CACHE_DIR). Sizes and hashes
 * are what survive that.
 *
 * Memoized per process and computed lazily — a cold cache never asks for it.
 * 'unknown' means the pipeline could not be read, which must never invalidate
 * (same rule as the svelte version: a process that could not look should not
 * destroy a cache shared with every other worker).
 */
export declare const getPipelineStamp: () => Promise<string>;
/**
 * Can this manifest stand for artifacts produced by THIS process?
 *
 * Two ways it cannot, and both mean "every source hash still matches, yet the
 * output on disk was made by something else":
 *
 * - a different svelte version (the compiler changed),
 * - a different compile pipeline (preprocessors, import rewriting, transforms —
 *   all of @magic/test's own code between the source and the artifact).
 *
 * An UNRESOLVED value ('unknown': a package or pipeline we could not read)
 * never invalidates — on EITHER side. A process that merely failed to look must
 * not destroy a cache directory shared with every other worker of the run, and
 * neither must a process that cannot judge the recorded value: a manifest
 * stamped 'unknown' (written from source, where the pipeline cannot be
 * fingerprinted) has to be ignorable rather than a reason to wipe.
 */
export declare const isStaleManifest: (m: Pick<CacheManifest, 'svelteVersion' | 'pipeline'>, current: {
    svelteVersion: string;
    pipeline: string;
}) => boolean;
export declare const loadManifest: () => Promise<CacheManifest | null>;
export declare const saveManifest: (manifest?: CacheManifest) => Promise<void>;
export declare const mutateManifestLocked: (fn: (m: CacheManifest) => void | Promise<void>) => Promise<CacheManifest | null>;
export interface ManifestMutationResult {
    /** How many source entries the mutation actually removed. */
    deleted: number;
    /** False when the mutation was skipped (manifest unreadable) — nothing written. */
    written: boolean;
}
export type ManifestMutation = {
    kind: 'set-source';
    path: string;
    entry: SourceVersion;
} | {
    kind: 'drop-sources';
    paths: string[];
};
export interface ManifestWorkerRequest {
    id: number;
    mutation: ManifestMutation;
}
export interface ManifestWorkerResponse {
    id: number;
    result?: ManifestMutationResult;
    error?: string;
}
/**
 * Apply one mutation on the CALLING thread under the file lock. Used by the
 * dedicated worker (its normal job) and by callers as a fallback when the
 * worker is unavailable. Exported for the worker.
 */
export declare const applyManifestMutationOnDisk: (mutation: ManifestMutation) => Promise<ManifestMutationResult>;
/**
 * Terminate every manifest worker on this thread and close their channels.
 * Called by the CLI once the run is over: no further mutations can arrive,
 * and a live worker's channel keeps the event loop ref'd.
 */
export declare const teardownManifestWorkers: () => void;
/**
 * Apply one manifest mutation. Routed through the dedicated writer worker so a
 * starved calling thread never holds the file lock; falls back to a local apply
 * when the worker is unavailable.
 */
export declare const mutateManifest: (mutation: ManifestMutation) => Promise<ManifestMutationResult>;
export declare const getCachedCompile: (sourcePath: string) => Promise<{
    js: string;
    css: unknown;
    hash: string;
} | null>;
/**
 * Record a compiled artifact for `sourcePath`.
 *
 * `version` describes the source version that produced `compiledJs` — the one
 * `readSource`/`compileSvelte` returned. It is required on purpose: stat'ing
 * the file here instead would describe whatever the file looks like *now*, and
 * the window between reading the source and this call is the whole compile
 * (25ms-800ms measured on a real project, most of it `processImports` walking
 * the dependency tree). An entry recorded that way survives every later
 * validation — its hash is the new content's, its mtime/size the new file's —
 * and serves the previous version's output until the source changes again.
 */
export declare const recordCompile: (sourcePath: string, compiledJs: string, version: SourceVersion) => Promise<void>;
export declare const clearCache: () => Promise<void>;
/**
 * One-shot cleanup of manifest entries whose source no longer exists (e.g.
 * /tmp fixture packages created by test runs). Called at run start, best
 * effort — a failed sweep never affects the run. Individual stale entries
 * are also dropped lazily by getCachedCompile when it hits a missing source.
 */
export declare const sweepStaleManifest: () => Promise<number>;
/**
 * Drop manifest entries by source path.
 *
 * Used by the cache cap: an evicted artifact is already a safe miss
 * (getCachedCompile checks the file exists), but leaving its entry behind
 * keeps the manifest describing artifacts that are not there — and the
 * manifest is what every worker reads first.
 *
 * @param {Iterable<string>} keys source paths
 * @returns {Promise<number>} how many entries were dropped
 */
export declare const dropManifestEntries: (keys: Iterable<string>) => Promise<number>;
export declare const getCacheDir: () => string;
export {};

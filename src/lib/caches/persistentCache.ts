import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MessageChannel, Worker, type MessagePort } from 'node:worker_threads'

import fs from '@magic/fs'
import is from '@magic/types'

import { CACHE_DIR } from '../../constants.js'
import { isObj } from '../guards.js'
import { clearResolveTransformCache } from './resolveTransformCache.js'

const MANIFEST_FILE = path.join(CACHE_DIR, 'manifest.json')
const LOCK_FILE = path.join(CACHE_DIR, 'manifest.lock')

/**
 * Definitive "this path is not there" errors. EVERYTHING else is transient:
 * EMFILE/ENFILE (fd exhaustion under a 16-worker run), EIO, ENOMEM, EAGAIN…
 * — the file may well exist and a retry would have succeeded.
 *
 * Cache code must never act DESTRUCTIVELY on a transient error: dropping an
 * entry, rewriting the manifest from an unreadable copy, or invalidating the
 * whole cache turns one moment of resource pressure into a wiped warm cache
 * and phantom misses that look like cache bugs. Report a miss instead and
 * leave the on-disk state alone.
 */
/** The errno `code` of a caught error, if any (any error-like object). */
const errCode = (e: unknown): string | undefined =>
  isObj(e) && is.str(e.code) ? e.code : undefined

const isMissing = (e: unknown): boolean => {
  const code = errCode(e)
  return code === 'ENOENT' || code === 'ENOTDIR'
}

interface SourceEntry {
  /** Recorded for diagnostics and for saveManifest's newer-entry merge rule.
   *  NOT a validator: getCachedCompile decides on the hash alone. */
  mtime: number
  size?: number
  /** sha256 of the source bytes the artifact was compiled from. */
  hash: string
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
  mtime: number
  size: number
  hash: string
}

const sha256 = (content: string): string =>
  crypto.createHash('sha256').update(content).digest('hex')

/**
 * Stat AND read a source in one step, returning both the bytes and the version
 * they came from. Statting first is deliberate: if the file changes between the
 * stat and the read, the recorded (mtime, size) pair no longer matches the file
 * on disk, so the next lookup misses and recompiles — a miss is always safe,
 * a stale hit is not.
 */
export const readSource = async (
  filePath: string,
): Promise<{ source: string; version: SourceVersion }> => {
  const before = await fs.stat(filePath)
  const source = await fs.readFile(filePath, 'utf-8')

  return { source, version: { mtime: before.mtimeMs, size: before.size, hash: sha256(source) } }
}

interface CacheManifest {
  version: number
  svelteVersion: string
  /**
   * Fingerprint of the compile pipeline itself (see getPipelineStamp). The
   * compiled artifact is a function of the source AND of the pipeline that
   * produced it, so a pipeline change has to invalidate exactly like a svelte
   * upgrade does — otherwise every entry keeps validating (the source hashes
   * are untouched) and stale output is served forever.
   */
  pipeline?: string
  sources: Record<string, SourceEntry>
}

/** Shape-validate a parsed source entry: a corrupt cache file must never masquerade as one. */
const isSourceEntry = (v: unknown): v is SourceEntry =>
  isObj(v) && is.number(v.mtime) && is.str(v.hash)

/** Shape-validate a parsed manifest (see isSourceEntry). */
const isCacheManifest = (v: unknown): v is CacheManifest =>
  isObj(v) &&
  is.number(v.version) &&
  is.str(v.svelteVersion) &&
  (v.pipeline === undefined || is.str(v.pipeline)) &&
  isObj(v.sources) &&
  Object.values(v.sources).every(isSourceEntry)

// Shared relative-path mapping for the compile cache location of a source
// file. Used by BOTH getCachePath here and getTempFilePath (svelte/compile)
// so the "persistent cache file" and the "temp file" are always the same
// path. Sources that resolve outside the project (pnpm store, monorepo
// siblings, /tmp fixtures) would otherwise escape CACHE_DIR via `../`
// relatives and scatter compiled files through the project tree — anchor
// them under `outside/`.
export const getCacheRelPath = (sourcePath: string): string => {
  let rel = path.relative(process.cwd(), sourcePath)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    rel = path.join('outside', sourcePath)
  }
  return rel.replace(/\.svelte$/, '.svelte.js')
}

// In-memory caches for performance
let manifestCache: CacheManifest | null = null
// The on-disk mtime the in-memory manifest was loaded from. Parallel test
// workers share the manifest file: reload whenever another worker has
// written a newer version so cache entries recorded mid-run are visible.
let manifestMtime = 0
let manifestSize = -1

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
export const hashFile = async (filePath: string): Promise<string> => {
  const content = await fs.readFile(filePath, 'utf-8')
  return sha256(content)
}

// Atomic write: a concurrent reader (sibling worker) must never observe a
// truncated/partial file — write to a unique temp name, then rename (POSIX
// renames are atomic).
export const writeAtomic = async (filePath: string, content: string): Promise<void> => {
  const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await fs.writeFile(tmp, content)
  try {
    await fs.rename(tmp, filePath)
  } catch (e) {
    try {
      await fs.unlink(tmp)
    } catch {
      // temp cleanup is best-effort
    }
    throw e
  }
}

// Get relative cache path for a source file
const getCachePath = (sourcePath: string): string => {
  return path.join(CACHE_DIR, getCacheRelPath(sourcePath))
}

// Installed svelte version (lazy read, cached). Used to invalidate the whole
// cache when svelte is upgraded — the compiled output is a function of the
// compiler, not just the source hash.
let installedSvelteVersion: string | undefined

/** The svelte version this process compiles with ('unknown' when unreadable). */
export const getInstalledSvelteVersion = async (): Promise<string> => {
  if (installedSvelteVersion === undefined) {
    let version = 'unknown'
    try {
      const pkgData = await fs.readFile(
        path.join(process.cwd(), 'node_modules/svelte/package.json'),
        'utf-8',
      )
      version = (JSON.parse(pkgData) as { version?: string }).version ?? 'unknown'
    } catch (e) {
      if (!isMissing(e)) {
        // Transient read error (fd exhaustion, EIO): do NOT memoize
        // 'unknown' — a permanently wrong version would make every later
        // loadManifest see a mismatch and rm -rf the shared cache dir for
        // every worker. Re-read on the next call instead.
        return 'unknown'
      }
      // svelte genuinely not installed → memoize 'unknown'
    }
    installedSvelteVersion = version
  }
  return installedSvelteVersion
}

/**
 * The directories whose code produces cached artifacts: the svelte compile
 * pipeline (compile, preprocess, import rewriting, transforms) and the loader
 * stage that transpiles test files. Resolved relative to THIS module, so the
 * compiled layout (…/dist/lib/caches → …/dist/lib/svelte) and the source layout
 * both land on the right tree without a hardcoded package layout.
 */
const MODULE_URL = import.meta.url
const HERE = path.dirname(fileURLToPath(MODULE_URL))
const PIPELINE_DIRS = [
  path.resolve(HERE, '..', 'svelte'),
  path.resolve(HERE, '..', '..', 'bin', 'lib'),
]

let pipelineStamp: string | undefined

/**
 * Recursive *.js listing.
 *
 * Hand-rolled on purpose: `fs.getFiles(dir, { extension: '.js' })` from
 * @magic/fs 0.0.41 filters the PARENT DIRECTORY path against the extension
 * (`relativePath.endsWith(extension)` where relativePath is the entry's parent
 * dir), so every call with an extension filter returns [] — which would have
 * made this stamp silently 'unknown' and the invalidation a no-op.
 */
const collectJs = async (dir: string, into: string[], depth = 0): Promise<void> => {
  if (depth > 4) {
    return
  }

  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      await collectJs(path.join(dir, entry.name), into, depth + 1)
    } else if (entry.name.endsWith('.js')) {
      into.push(path.join(dir, entry.name))
    }
  }
}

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
export const getPipelineStamp = async (): Promise<string> => {
  if (pipelineStamp !== undefined) {
    return pipelineStamp
  }

  /*
   * Only the compiled pipeline can be stamped. @magic/test's own suite runs the
   * runner from dist and its tests from src (imports resolve to ./src), so the
   * two layouts would compute two different stamps for one run and keep wiping
   * each other's cache mid-test. Consumers never hit that: their runner and
   * workers both load the installed dist. From source there is nothing reliable
   * to judge, so report 'unknown' — which never invalidates.
   */
  if (!MODULE_URL.endsWith('.js')) {
    return 'unknown'
  }

  const files: string[] = []

  for (const dir of PIPELINE_DIRS) {
    await collectJs(dir, files)
  }

  if (files.length === 0) {
    return 'unknown'
  }

  files.sort()

  const hash = crypto.createHash('sha256')
  let ok = true

  for (const file of files) {
    try {
      hash.update(path.relative(HERE, file))
      hash.update(await fs.readFile(file, 'utf-8'))
    } catch {
      ok = false
      break
    }
  }

  if (!ok) {
    // A transient read failure must not be remembered as a real stamp — every
    // worker would then invalidate the shared cache on a mismatch.
    return 'unknown'
  }

  pipelineStamp = hash.digest('hex')
  return pipelineStamp
}

let clearInFlight: Promise<void> | null = null
const clearCacheLocked = async (): Promise<void> => {
  clearInFlight ??= (async () => {
    try {
      await clearCache()
    } finally {
      clearInFlight = null
    }
  })()
  return clearInFlight
}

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
export const isStaleManifest = (
  m: Pick<CacheManifest, 'svelteVersion' | 'pipeline'>,
  current: { svelteVersion: string; pipeline: string },
): boolean =>
  (current.svelteVersion !== 'unknown' &&
    m.svelteVersion !== 'unknown' &&
    m.svelteVersion !== current.svelteVersion) ||
  (current.pipeline !== 'unknown' && m.pipeline !== 'unknown' && m.pipeline !== current.pipeline)

export const loadManifest = async (): Promise<CacheManifest | null> => {
  try {
    const stats = await fs.stat(MANIFEST_FILE)
    // mtime AND size: two writes inside one mtime tick (a save and the record
    // that follows it land microseconds apart) share an mtime, and the older
    // in-memory copy would then mask the newer file for the rest of the process
    // — the same blind spot saveManifest already guards against by reading from
    // disk. A size change is the cheap signal that the file was rewritten.
    if (manifestCache && stats.mtimeMs === manifestMtime && stats.size === manifestSize) {
      return manifestCache
    }
    const data = await fs.readFile(MANIFEST_FILE, 'utf-8')
    const parsed: unknown = JSON.parse(data)
    if (!isCacheManifest(parsed)) {
      // Corrupt or foreign manifest — handled exactly like unparseable JSON
      // below (fall back to the last good in-memory copy).
      throw new Error('manifest failed shape validation')
    }
    const m = parsed
    // Compiler changed since the cache was recorded → the compiled output is
    // stale even though every source hash still matches. Invalidate once;
    // the next recordCompile rewrites the manifest with the new version.
    //
    // An UNRESOLVED version ('unknown': svelte not installed here, or a
    // transient read failure) must never invalidate: a process that merely
    // could not read the version would otherwise rm -rf the cache dir shared
    // with every other worker of the run.
    if (
      isStaleManifest(m, {
        svelteVersion: await getInstalledSvelteVersion(),
        pipeline: await getPipelineStamp(),
      })
    ) {
      await clearCacheLocked()
      return null
    }
    manifestCache = m
    manifestMtime = stats.mtimeMs
    manifestSize = stats.size
    return manifestCache
  } catch (e) {
    if (isMissing(e)) {
      // No manifest on disk yet — a genuine cold cache.
      return null
    }
    // Transient stat/read error (or an unparseable manifest): fall back to
    // the last good in-memory copy. Reporting "no cache" here would force a
    // recompile of every component and look exactly like a broken cache.
    return manifestCache
  }
}

export const saveManifest = async (manifest?: CacheManifest): Promise<void> => {
  // Merge with the latest on-disk manifest so concurrent writers (parallel
  // test workers) don't clobber each other's entries: a stale in-memory copy
  // must not drop entries another worker recorded in the meantime.
  //
  // The merge must read the DISK (not the in-memory copy — a stale mtime can
  // mask another writer's save within the same mtime tick) and runs under a
  // short file lock so the read-merge-write window is atomic across
  // processes. Losing this window previously let a worker's save silently
  // drop entries other workers had just recorded (→ phantom cache misses
  // and duplicate compiles).
  const token = await acquireManifestLock()
  const heartbeat = startManifestLockHeartbeat(token)
  try {
    let latest: CacheManifest | null = null
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(MANIFEST_FILE, 'utf-8'))
      if (isCacheManifest(parsed)) {
        latest = parsed
      }
    } catch {
      // no manifest on disk yet (or one we cannot trust — same handling)
    }
    let m: CacheManifest | null | undefined = manifest
    if (!m) {
      m = latest
    } else if (latest) {
      for (const [key, value] of Object.entries(latest.sources)) {
        const mine = m.sources[key]
        if (!mine || (value.mtime ?? 0) > (mine.mtime ?? 0)) {
          m.sources[key] = value
        }
      }
    }
    if (!m) {
      return
    }
    await fs.mkdirp(CACHE_DIR)
    const written = JSON.stringify(m, null, 2)
    await writeAtomic(MANIFEST_FILE, written)
    const after = await fs.stat(MANIFEST_FILE)
    manifestCache = m
    manifestMtime = after.mtimeMs
    manifestSize = after.size
  } finally {
    clearInterval(heartbeat)
    await releaseManifestLock(token)
  }
}

/**
 * Cross-process lock around manifest read-modify-write operations.
 * The lock file holds {pid, token, time}.
 *
 * - Acquisition is atomic (link/O_EXCL) with a retry loop. There is NO
 *   timeout escape: proceeding unlocked is exactly the lost-update bug this
 *   lock exists to prevent (under event-loop starvation — e.g. a sync svelte
 *   compile — a 500ms timeout let concurrent mutations interleave their
 *   read-modify-write windows).
 * - A waiter steals the lock when its holder is dead (pid check), the lock
 *   record is unreadable and >2s old, or the age is >10s (pathological
 *   stall).
 * - Release is token-checked: a stale holder whose lock was stolen cannot
 *   delete the new holder's lock file.
 */
interface ManifestLockRecord {
  pid: number
  token: string
  time: number
}

const isLockRecord = (v: unknown): v is ManifestLockRecord =>
  isObj(v) && is.number(v.pid) && is.str(v.token) && is.number(v.time)

const readLockRecord = async (): Promise<ManifestLockRecord | null> => {
  try {
    const raw = await fs.readFile(LOCK_FILE, 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    return isLockRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

const pidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    // EPERM means the pid exists (different user); ESRCH means dead
    return errCode(e) === 'EPERM'
  }
}

/**
 * One acquisition attempt; true when this caller holds the lock.
 *
 * The record is staged in a temp file and `link`ed into place. link() is
 * atomic and fails with EEXIST when the lock exists (same semantics as
 * O_EXCL) but publishes a COMPLETE record. The old create-then-write order
 * made the lock observable as an EMPTY file while the holder sat between the
 * two syscalls — under event-loop starvation that window lasts seconds, every
 * waiter read it as "holder crashed before writing its record" and stole the
 * lock, and two processes then ran their read-modify-write concurrently, so
 * one silently lost the entries it had just written (→ phantom misses for
 * components another worker had recorded).
 */
const takeManifestLock = async (token: string): Promise<boolean> => {
  const rec = JSON.stringify({
    pid: process.pid,
    token,
    time: Date.now(),
  } satisfies ManifestLockRecord)

  const tmp = `${LOCK_FILE}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  try {
    await fs.writeFile(tmp, rec)
  } catch {
    // Cannot even stage the record (EMFILE, ENOSPC) — retry later
    return false
  }

  try {
    try {
      await fs.link(tmp, LOCK_FILE)
      return true
    } catch (e) {
      if (errCode(e) === 'EEXIST') {
        return false
      }
      // link() unavailable here (exotic filesystem): fall back to the
      // O_EXCL create+write order.
      const fh = await fs.open(LOCK_FILE, 'wx')
      try {
        await fh.writeFile(rec)
        return true
      } finally {
        await fh.close().catch(() => undefined)
      }
    }
  } catch {
    return false
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => undefined)
  }
}

const acquireManifestLock = async (): Promise<string> => {
  const token = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  for (;;) {
    if (await takeManifestLock(token)) {
      return token
    }

    // Someone holds it — can we steal?
    const rec = await readLockRecord()
    let steal = false
    try {
      const st = await fs.stat(LOCK_FILE)
      const age = Date.now() - st.mtimeMs
      if (rec === null) {
        // Unreadable record: a foreign/unparseable lock file. (Our own
        // acquisitions always publish a complete record — see
        // takeManifestLock — so this is no longer our own create/write gap.)
        steal = age > 2000
      } else if (rec.pid !== process.pid && !pidAlive(rec.pid)) {
        steal = true
      } else if (age > 10000) {
        // Pathological stall. A slow-but-yielding holder keeps the lock
        // fresh via the heartbeat (startManifestLockHeartbeat), so this
        // only fires for a genuinely wedged process — e.g. a same-pid
        // holder frozen behind a long SYNC task, where the heartbeat
        // cannot run either. Steal; the stale holder's release is
        // neutralized by the token check.
        steal = true
      }
    } catch {
      // lock vanished mid-check — retry
    }
    if (steal) {
      await fs.rm(LOCK_FILE, { force: true }).catch(() => undefined)
      continue
    }
    await new Promise(resolve => setTimeout(resolve, 2 + Math.random() * 6))
  }
}

const releaseManifestLock = async (token: string): Promise<void> => {
  // Bounded retry: a transient failure here orphans the lock record, and an
  // orphaned record is what the 10s age-steal recovers from — the steal and
  // everything it sets in motion (stolen-from holders fencing their writes,
  // lost mutations) is the whole lost-update cascade. Retrying the release
  // turns a transient read/write failure into a retry instead of an orphan.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const rec = await readLockRecord()
      if (rec && rec.token === token) {
        await fs.rm(LOCK_FILE, { force: true })
        return
      }
      // token mismatch (or no record): our lock was stolen — never delete it
      return
    } catch {
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }
}

/*
 * Keep a held lock fresh while a (possibly slow) manifest RMW runs.
 *
 * The steal path treats a lock older than 10s as a pathological stall —
 * and under full-suite load the RMW itself (read + parse + mutate +
 * stringify + atomic write of a multi-MB manifest under I/O starvation)
 * can exceed that. A steal mid-RMW is a LOST UPDATE: both sides then
 * write from their own earlier read, and the later write drops the
 * other's entries — reproduced in a full run as five steals at age >10s
 * against LIVE same-process holders, and a just-recorded cache entry
 * missing on the very next lookup. A holder that is merely slow — not
 * frozen — heartbeats instead, so the age rule only ever fires for
 * genuinely wedged processes. The interval must stay well under the 10s
 * steal threshold; a heartbeat cannot fire while the loop is
 * synchronously blocked, which is exactly the case the steal path
 * exists for.
 */
const MANIFEST_LOCK_HEARTBEAT_MS = 3000

const startManifestLockHeartbeat = (token: string): ReturnType<typeof setInterval> => {
  return setInterval(() => {
    void (async () => {
      try {
        const rec = await readLockRecord()
        if (!rec || rec.token !== token) {
          // no longer ours — a steal already happened; never re-publish
          return
        }
        // atomic replace with identical content: fresh mtime, same token
        await writeAtomic(LOCK_FILE, JSON.stringify(rec))
      } catch {
        // best effort — a vanished lock is handled by the next acquisition
      }
    })()
  }, MANIFEST_LOCK_HEARTBEAT_MS)
}

/**
 * Read the manifest fresh from disk, apply `fn`, write back — atomically
 * across processes (file lock). Used by every mutation path so deletions
 * (lazy stale-drop, sweep) are not re-merged from a stale on-disk copy.
 */
/* Bounded re-read/re-apply attempts in mutateManifest before writing anyway. */
const MANIFEST_RMW_RETRIES = 3

export const mutateManifestLocked = async (
  fn: (m: CacheManifest) => void | Promise<void>,
): Promise<CacheManifest | null> => {
  /*
   * Outer loop: the write fence below can find our lock stolen (a holder
   * starved of event-loop time ages past the 10s steal threshold while its
   * RMW continuation is queued behind the backlog). Instead of dropping the
   * mutation — a lost record is a phantom miss — re-acquire and redo it. A
   * redo only fails the same way if stolen from again inside its
   * millisecond-wide write window; the attempts make that vanishing.
   */
  for (let fenceAttempt = 0; ; fenceAttempt++) {
    const token = await acquireManifestLock()
    const heartbeat = startManifestLockHeartbeat(token)
    try {
      let m: CacheManifest | null = null
      for (let attempt = 0; ; attempt++) {
        /*
         * Optimistic concurrency on top of the lock. Record the manifest's
         * identity (mtime+size) before reading and re-check it after `fn`
         * ran: a write landing in between means our read went stale. While
         * we "hold" the lock that only happens when a starved holder was
         * stolen from and its DELAYED write interleaved with the stealer's
         * — reproduced in a full run as five steals at age >10s against
         * live holders, and a just-recorded cache entry missing on the very
         * next lookup (the stealer's commit clobbered by the stalled
         * holder's late write). Re-read and re-apply instead of clobbering;
         * every caller's fn is idempotent (set/delete/filter). Bounded:
         * after the retries we write anyway — the check only ever narrows
         * the lost-update window, it can never widen it.
         */
        let beforeMtime: number | null = null
        let beforeSize = -1
        try {
          const st = await fs.stat(MANIFEST_FILE)
          beforeMtime = st.mtimeMs
          beforeSize = st.size
        } catch {
          // no manifest on disk yet
        }

        try {
          const parsed: unknown = JSON.parse(await fs.readFile(MANIFEST_FILE, 'utf-8'))
          if (!isCacheManifest(parsed)) {
            // A file we cannot trust — classify it like unparseable JSON so
            // the rebuild branch below applies (not the transient-error bail).
            throw new SyntaxError('manifest failed shape validation')
          }
          m = parsed
        } catch (e) {
          if (!isMissing(e) && !(e instanceof SyntaxError)) {
            // Transient read error: rebuilding from an UNREADABLE manifest
            // would write back an empty one and drop every other worker's
            // entries. Skip this mutation instead — the entry is recorded on
            // the next compile.
            return null
          }
          // No manifest yet, or one we cannot parse (atomic writes make a
          // torn file impossible; this is the corrupt-foreign-file case).
          m = {
            version: 1,
            svelteVersion: await getInstalledSvelteVersion(),
            pipeline: await getPipelineStamp(),
            sources: {},
          }
        }
        await fn(m)

        let concurrent = false
        try {
          const st = await fs.stat(MANIFEST_FILE)
          concurrent = st.mtimeMs !== beforeMtime || st.size !== beforeSize
        } catch {
          // vanished between the attempts — only "concurrent" if it was
          // there before (a cold cache staying cold is not a write)
          concurrent = beforeMtime !== null
        }
        if (!concurrent || attempt >= MANIFEST_RMW_RETRIES) {
          break
        }
      }

      if (!m) {
        return null
      }
      /*
       * FENCE: verify we still hold the lock immediately before writing. If it
       * was stolen while we were starved, the stealer has already committed its
       * RMW and our write would clobber it with our stale read — the lost
       * update the whole lock exists to prevent, and no read-side check can
       * close the check-then-rename gap under starvation. Retry the mutation
       * under a fresh lock instead of writing over the stealer's commit.
       */
      const liveRec = await readLockRecord()
      if (!liveRec || liveRec.token !== token) {
        if (fenceAttempt >= 2) {
          // Stolen twice inside millisecond windows: drop rather than loop
          // forever. A lost record is a cache miss that self-heals (the next
          // lookup recompiles and re-records); a clobber is data loss.
          return null
        }
        clearInterval(heartbeat)
        continue
      }
      await fs.mkdirp(CACHE_DIR)
      const written = JSON.stringify(m, null, 2)
      await writeAtomic(MANIFEST_FILE, written)
      const after = await fs.stat(MANIFEST_FILE)
      manifestCache = m
      manifestMtime = after.mtimeMs
      manifestSize = after.size
      return m
    } finally {
      clearInterval(heartbeat)
      await releaseManifestLock(token)
    }
  }
}

/* ---------------------------------------------------------------------------
 * Manifest mutations — routed through a dedicated writer worker.
 *
 * WHY: every manifest write used to run mutateManifestLocked() on the CALLING
 * thread. The main thread runs all suites on one event loop; when it backs up
 * (a heavy concurrent phase), an in-flight mutation's fs continuations queue
 * behind the backlog and the file lock stays held for the whole stall —
 * measured at ~10s, serializing every other thread's recordCompile and
 * surfacing as 10s bridge blocks that starve timer-based tests. The heartbeat
 * keeps a starved holder's lock "fresh", so waiters correctly do NOT steal —
 * they simply wait out the stall.
 *
 * FIX: mutations are message-passed to ONE dedicated worker thread whose only
 * job is manifest RMW. It never runs tests, so its event loop never backs up
 * and the lock is held for milliseconds. Caller threads never touch the file
 * lock in the normal path. If the worker is unavailable, fails, or stalls past
 * a timeout, the caller falls back to applying the mutation locally (the old
 * behavior) — correctness never depends on the worker.
 *
 * Mutations are serializable descriptions, not functions: functions cannot
 * cross a worker boundary. The worker re-applies them under the same lock.
 * ------------------------------------------------------------------------ */

export interface ManifestMutationResult {
  /** How many source entries the mutation actually removed. */
  deleted: number
  /** False when the mutation was skipped (manifest unreadable) — nothing written. */
  written: boolean
}

export type ManifestMutation =
  | { kind: 'set-source'; path: string; entry: SourceVersion }
  | { kind: 'drop-sources'; paths: string[] }

export interface ManifestWorkerRequest {
  id: number
  mutation: ManifestMutation
}

export interface ManifestWorkerResponse {
  id: number
  result?: ManifestMutationResult
  error?: string
}

/** Shape-validate a worker's mutation result before it crosses back over. */
const isMutationResult = (v: unknown): v is ManifestMutationResult =>
  isObj(v) && is.number(v.deleted) && is.boolean(v.written)

const applyManifestMutation = (m: CacheManifest, mutation: ManifestMutation): number => {
  if (mutation.kind === 'set-source') {
    m.sources[mutation.path] = mutation.entry
    return 0
  }
  let deleted = 0
  for (const p of mutation.paths) {
    if (m.sources[p]) {
      delete m.sources[p]
      deleted++
    }
  }
  return deleted
}

/**
 * Apply one mutation on the CALLING thread under the file lock. Used by the
 * dedicated worker (its normal job) and by callers as a fallback when the
 * worker is unavailable. Exported for the worker.
 */
export const applyManifestMutationOnDisk = async (
  mutation: ManifestMutation,
): Promise<ManifestMutationResult> => {
  let deleted = 0
  const m = await mutateManifestLocked(manifest => {
    deleted = applyManifestMutation(manifest, mutation)
  })
  return { deleted, written: m !== null }
}

// --- dedicated manifest writer worker ------------------------------------

const MANIFEST_WORKER_TIMEOUT_MS = 30_000

let manifestWorker: Worker | null = null
// The main-side MessagePort. An EXPLICIT channel (not worker.postMessage) is
// used so the port can be unref()'d directly: worker.unref() alone does NOT
// unref the implicit IPC port, which would keep the event loop (and any child
// process that mutates then exits) alive forever.
let manifestWorkerPort: MessagePort | null = null
let manifestWorkerBroken = false
// Bounded respawn: a transient break (e.g. EMFILE at spawn under load) must not
// cost the whole run its speedup, but a persistently broken worker must not be
// respawned forever either. After this many breaks the worker is given up on
// and mutations fall back to the local apply for the rest of the process.
const MANIFEST_WORKER_MAX_BREAKS = 3
let manifestWorkerBreaks = 0
let manifestMutationId = 1
const pendingManifestMutations = new Map<
  number,
  { resolve: (r: ManifestMutationResult) => void; reject: (e: unknown) => void }
>()

const rejectAllPendingManifestMutations = (err: Error): void => {
  for (const [, p] of pendingManifestMutations) {
    p.reject(err)
  }
  pendingManifestMutations.clear()
}

// --- cross-module-copy registry ------------------------------------------
// globalThis so the CLI's end-of-run teardown reaches workers created by ANY
// copy of this module on the thread (dogfood runs load both the dist and the
// src copy: test files resolve '#lib/...' to src, the runner to dist). A
// live worker's channel keeps the event loop ref'd (worker.unref() does not
// unref the implicit IPC port), so without the teardown the process would
// linger after the final "Ran ..." line.
interface ManifestWorkerEntry {
  worker: Worker
  port: MessagePort
}
const manifestWorkerRegistryKey = '__magicTestManifestWorkers'
const getManifestWorkerRegistry = (): Set<ManifestWorkerEntry> => {
  const g = globalThis as Record<string, unknown>
  const existing = g[manifestWorkerRegistryKey]
  if (existing instanceof Set) {
    return existing
  }
  const registry = new Set<ManifestWorkerEntry>()
  g[manifestWorkerRegistryKey] = registry
  return registry
}
const registerManifestWorker = (worker: Worker, port: MessagePort): void => {
  const reg = getManifestWorkerRegistry()
  reg.add({ worker, port })
  worker.on('exit', () => {
    for (const entry of [...reg]) {
      if (entry.worker === worker) {
        reg.delete(entry)
      }
    }
  })
}

/**
 * Terminate every manifest worker on this thread and close their channels.
 * Called by the CLI once the run is over: no further mutations can arrive,
 * and a live worker's channel keeps the event loop ref'd.
 */
export const teardownManifestWorkers = (): void => {
  for (const entry of getManifestWorkerRegistry()) {
    try {
      entry.port.close()
    } catch {
      // already closed
    }
    try {
      void entry.worker.terminate().catch(() => undefined)
    } catch {
      // already dead
    }
  }
  getManifestWorkerRegistry().clear()
  if (manifestWorkerPort) {
    try {
      manifestWorkerPort.close()
    } catch {
      // already closed
    }
  }
  if (manifestWorker) {
    try {
      void manifestWorker.terminate().catch(() => undefined)
    } catch {
      // already dead
    }
  }
  manifestWorker = null
  manifestWorkerPort = null
}

// One worker break: count it, drop the dead references, and fail the in-flight
// mutations (their callers fall back to a local apply). Once the break budget is
// exhausted the worker is marked broken for good.
const recordManifestWorkerBreak = (err: Error): void => {
  manifestWorkerBreaks++
  if (manifestWorkerBreaks >= MANIFEST_WORKER_MAX_BREAKS) {
    manifestWorkerBroken = true
  }
  // Close the main-side port before dropping it: the worker 'exit' path
  // reaches here WITHOUT breakWorker's close(), and an orphaned open port
  // (auto-ref'd by its 'message' listener) would keep the event loop alive
  // after the run - the process would sit until the CLI's exit backstop.
  if (manifestWorkerPort) {
    try {
      manifestWorkerPort.close()
    } catch {
      // already gone
    }
  }
  manifestWorker = null
  manifestWorkerPort = null
  rejectAllPendingManifestMutations(err)
}

const ensureManifestWorker = (): boolean => {
  if (manifestWorkerBroken) {
    return false
  }
  if (manifestWorker) {
    return true
  }
  try {
    // The worker script must be a REAL file (Worker URLs bypass the ESM loader
    // hooks), so it points at the dist layout — the same pattern the sync
    // bridge uses. src/ and dist/ sit at the same depth under the package root,
    // so one relative specifier resolves from both. --input-type is dropped for
    // the same reason as the bridge: it only applies to eval/STDIN input and
    // would kill a FILE worker spawned from a `--input-type=module` parent.
    const execArgv = process.execArgv.filter(a => !a.startsWith('--input-type'))
    const channel = new MessageChannel()
    const worker = new Worker(
      new URL('../../../dist/lib/caches/manifestWorker.js', import.meta.url),
      {
        execArgv,
        workerData: { port: channel.port2 },
        transferList: [channel.port2],
      },
    )
    // Neither the worker nor its main-side port may keep the process alive on
    // their own (a child process that mutates then exits must still exit). The
    // port is ref'd ONLY while a mutation is in flight (see
    // routeManifestMutation) and unref'd when idle: an attached 'message'
    // listener auto-refs the port, so the idle state must unref it explicitly.
    worker.unref()
    channel.port1.unref()
    registerManifestWorker(worker, channel.port1)
    channel.port1.on('message', (msg: ManifestWorkerResponse) => {
      const pending = pendingManifestMutations.get(msg.id)
      if (!pending) {
        return
      }
      pendingManifestMutations.delete(msg.id)
      if (msg.error) {
        pending.reject(new Error(msg.error))
      } else if (isMutationResult(msg.result)) {
        pending.resolve(msg.result)
      } else {
        pending.reject(new Error('manifest writer worker returned a malformed result'))
      }
    })
    const breakWorker = (err: Error): void => {
      try {
        channel.port1.close()
      } catch {
        // already gone
      }
      try {
        worker.terminate()
      } catch {
        // already gone
      }
      recordManifestWorkerBreak(err)
    }
    // Guard on `manifestWorker === worker` so an error+exit pair for the same
    // worker counts as ONE break regardless of which fires first.
    worker.on('error', err => {
      if (manifestWorker === worker) {
        breakWorker(is.error(err) ? err : new Error(String(err)))
      }
    })
    worker.on('exit', () => {
      if (manifestWorker === worker) {
        recordManifestWorkerBreak(new Error('manifest writer worker exited'))
      }
    })
    manifestWorker = worker
    manifestWorkerPort = channel.port1
    return true
  } catch (e) {
    recordManifestWorkerBreak(is.error(e) ? e : new Error(String(e)))
    return false
  }
}

/**
 * Send one mutation to the dedicated worker and await its result. Resolves to
 * null when the worker is unavailable / failed / stalled, signalling the caller
 * to apply the mutation locally instead.
 */
const routeManifestMutation = (
  mutation: ManifestMutation,
): Promise<ManifestMutationResult | null> => {
  if (!ensureManifestWorker()) {
    return Promise.resolve(null)
  }
  const port = manifestWorkerPort
  if (!port) {
    // ensureManifestWorker() just set it; the re-check keeps the null out of
    // the promise instead of casting it away.
    return Promise.resolve(null)
  }
  const id = manifestMutationId++
  return new Promise<ManifestMutationResult | null>(resolve => {
    let settled = false
    const settle = (value: ManifestMutationResult | null): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      pendingManifestMutations.delete(id)
      // Last in-flight mutation? Let the process exit again.
      if (pendingManifestMutations.size === 0) {
        port.unref()
      }
      resolve(value)
    }
    const timer = setTimeout(() => settle(null), MANIFEST_WORKER_TIMEOUT_MS)
    pendingManifestMutations.set(id, { resolve: r => settle(r), reject: () => settle(null) })
    try {
      // Ref the port so the response can wake the event loop while this
      // mutation is in flight; settle() unrefs it once none remain.
      port.ref()
      port.postMessage({ id, mutation } satisfies ManifestWorkerRequest)
    } catch {
      settle(null)
    }
  })
}

/**
 * Apply one manifest mutation. Routed through the dedicated writer worker so a
 * starved calling thread never holds the file lock; falls back to a local apply
 * when the worker is unavailable.
 */
export const mutateManifest = async (
  mutation: ManifestMutation,
): Promise<ManifestMutationResult> => {
  let result: ManifestMutationResult | null = null
  try {
    result = await routeManifestMutation(mutation)
  } catch {
    result = null
  }
  if (result) {
    return result
  }
  return applyManifestMutationOnDisk(mutation)
}

export const getCachedCompile = async (
  sourcePath: string,
): Promise<{ js: string; css: unknown; hash: string } | null> => {
  const m = await loadManifest()
  if (!m) {
    return null
  }

  const entry = m.sources[sourcePath]
  if (!entry) {
    return null
  }

  // The source hash is recomputed on EVERY lookup — there is no stat-only fast
  // path. Skipping the hash when mtime+size match looked free but was the one
  // case the entry could not survive: a rewrite that reproduces both (an
  // mtime-preserving copy, a restore) reads as "unchanged" and serves the
  // previous version's artifact forever. Even the identity pair (ino+ctime)
  // cannot be trusted on coarse-tick filesystems — see hashFile.
  let currentHash: string
  try {
    currentHash = await hashFile(sourcePath)
  } catch (e) {
    if (isMissing(e)) {
      // Source deleted since recording → stale entry; drop it so the
      // manifest doesn't grow unboundedly (e.g. /tmp fixture packages from
      // test runs). Fire-and-forget, under the manifest lock so the deletion
      // is not re-merged from a stale on-disk copy.
      void mutateManifest({ kind: 'drop-sources', paths: [sourcePath] }).catch(() => undefined)
    }
    // Any other error is transient (EMFILE/EIO/…): report a miss, but keep
    // the entry — deleting it here would evict a perfectly good cache entry
    // because of one failed stat.
    return null
  }

  if (currentHash !== entry.hash) {
    return null
  }

  // Check compiled file exists
  const compiledPath = getCachePath(sourcePath)
  // A missing artifact is a miss. Note this must never drop the manifest
  // entry: the compiled file can be re-written by the next compile, while a
  // dropped entry loses the mtime/size/hash record.
  try {
    await fs.stat(compiledPath)
  } catch {
    return null
  }

  const js = await fs.readFile(compiledPath, 'utf-8')
  return { js, css: null, hash: currentHash }
}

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
export const recordCompile = async (
  sourcePath: string,
  compiledJs: string,
  version: SourceVersion,
): Promise<void> => {
  // mtime+size is the fast-path validator, hash is authoritative
  const { mtime, size, hash } = version

  // Save compiled file first — a manifest entry without its compiled file is
  // a guaranteed miss (getCachedCompile checks existence), never a corrupt
  // hit.
  //
  // SINGLE-WRITER DISCIPLINE: another path (writeCompiledFile) usually
  // writes this exact content moments earlier. Re-writing identical bytes
  // only churns the file mtime (breaking "not rewritten on cache hit"
  // semantics) and can interleave with concurrent readers — skip the write
  // when the file is already byte-identical.
  const compiledPath = getCachePath(sourcePath)
  await fs.mkdirp(path.dirname(compiledPath))
  let existing: string | null = null
  try {
    existing = await fs.readFile(compiledPath, 'utf-8')
  } catch {
    // missing — will write
  }
  if (existing !== compiledJs) {
    await writeAtomic(compiledPath, compiledJs)
  }

  // Update manifest (locked read-modify-write; concurrent workers' entries
  // are preserved by the lock + fresh disk read)
  await mutateManifest({ kind: 'set-source', path: sourcePath, entry: { mtime, size, hash } })
}

export const clearCache = async (): Promise<void> => {
  try {
    await fs.rmrf(CACHE_DIR)
  } catch {
    // Ignore
  }
  manifestCache = null
  manifestMtime = 0
  manifestSize = -1
  await clearResolveTransformCache()
}

/**
 * One-shot cleanup of manifest entries whose source no longer exists (e.g.
 * /tmp fixture packages created by test runs). Called at run start, best
 * effort — a failed sweep never affects the run. Individual stale entries
 * are also dropped lazily by getCachedCompile when it hits a missing source.
 */
export const sweepStaleManifest = async (): Promise<number> => {
  // The bulk of the work (N existence checks) runs OUTSIDE the lock so the
  // lock window stays a short read-modify-write. A source created between
  // the check and the locked delete only loses its entry, which the next
  // recordCompile re-adds — harmless.
  const m = await loadManifest()
  if (!m) {
    return 0
  }
  const keys = Object.keys(m.sources)
  // fs.exists() reports false for EVERY error, so a transient EMFILE/EIO on
  // one of these checks used to read as "source gone" and delete live
  // entries. Only a definitive miss may drop an entry.
  const gone = await Promise.all(
    keys.map(async key => {
      try {
        await fs.stat(key)
        return false
      } catch (e) {
        return isMissing(e)
      }
    }),
  )
  // (gone[i] === true → the source is gone → this entry is stale)
  const missing = keys.filter((_, i) => gone[i])
  if (missing.length === 0) {
    return 0
  }
  const res = await mutateManifest({ kind: 'drop-sources', paths: missing })
  // The mutation is skipped when the manifest could not be read (transient
  // error) — nothing was deleted, so nothing was dropped.
  return res.written ? res.deleted : 0
}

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
export const dropManifestEntries = async (keys: Iterable<string>): Promise<number> => {
  const set = new Set(keys)
  if (set.size === 0) {
    return 0
  }

  const res = await mutateManifest({ kind: 'drop-sources', paths: [...set] })

  return res.written ? res.deleted : 0
}

export const getCacheDir = (): string => CACHE_DIR

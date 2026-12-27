import type { MessagePort } from 'node:worker_threads'

import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads'

import { isObj } from '../../../lib/guards.js'

import is from '@magic/types'

/**
 * The bridge: synchronous hooks calling into the async pipeline.
 *
 * module.registerHooks() (the DEP0205 replacement for module.register())
 * only accepts SYNCHRONOUS hook functions. Most of the loader's work is
 * sync-able (node:fs *Sync probes, the synchronous typescript/sync
 * transpiler, svelte's synchronous compileModule), but a few things cannot
 * be synchronous by nature:
 *
 *   - importing the user's vite.config.js (real ESM module evaluation),
 *   - fetching remote http(s) modules,
 *   - the full .svelte compile pipeline on a cache miss (async import
 *     resolution, barrel compilation, manifest recording).
 *
 * Those run in ONE helper worker thread that hosts the existing async
 * pipeline unchanged. The calling (sync) hook posts the task on a dedicated
 * MessageChannel and blocks on an Atomics.wait over a SharedArrayBuffer
 * until the worker signals completion — the same wall-clock behavior as the
 * old async loader (the importing thread waited for its loader thread), just
 * without the deprecation and the inter-thread hook serialization.
 *
 * The worker is spawned lazily on the first task and unref'd: processes that
 * never need an async task (warm cache, no vite config, no remote modules)
 * never pay for it, and it never keeps the process alive.
 */

/**
 * The sync-bridge task protocol. A discriminated union so the worker side
 * narrows each task's fields from `msg.type` — no per-field casts.
 */
export type BridgeTask =
  | { type: 'aliases'; configUrl: string; configDir: string }
  | { type: 'remote'; url: string }
  | { type: 'remoteSource'; url: string }
  | { type: 'compileSvelte'; filePath: string }
  | { type: 'compileSvelteJs'; filePath: string; source?: string }

export type BridgeRequest = BridgeTask & { id: number }

interface BridgeResponse {
  id: number
  error?: string
  [key: string]: unknown
}

/** Shallow shape validation for a response crossing the worker boundary. */
const isBridgeResponse = (v: unknown): v is BridgeResponse =>
  isObj(v) && is.number(v.id) && (v.error === undefined || is.str(v.error))

let worker: Worker | null = null
let port: MessagePort | null = null
let signal: Int32Array | null = null
let nextId = 1
let workerError: string | null = null
let workerDead = false

const TASK_TIMEOUTS: Record<'aliases' | 'compileSvelte' | 'compileSvelteJs', number> = {
  // A vite config import is a plain module evaluation — 30s is already
  // pathological (a config that hangs here hangs the old async loader too).
  aliases: 30_000,
  // Full svelte compiles are ms-scale; 2 minutes means "the worker died".
  compileSvelte: 120_000,
  compileSvelteJs: 120_000,
}

// The remote fetch bound lives in the worker (MAGIC_TEST_REMOTE_TIMEOUT_MS,
// lib/remote); this outer wait only catches a dead worker thread. It stays
// tight (fetch timeout + 5s) so a dead worker surfaces as a readable bridge
// error well within callers' guards (e.g. the workerDeath remote-fetch test
// SIGKILLs its child after 15s). Computed per call so a late env change is
// still honoured.
const taskTimeout = (type: BridgeTask['type']): number =>
  type === 'remote' || type === 'remoteSource'
    ? parseInt(process.env.MAGIC_TEST_REMOTE_TIMEOUT_MS || '30000', 10) + 5_000
    : (TASK_TIMEOUTS[type] ?? 60_000)

// The worker script must be a REAL file: Worker URLs bypass the ESM
// loader hooks entirely, so in source runs (this module lives under
// src/, where no compiled bridgeWorker.js exists) the specifier has to
// point at the dist layout directly — the same pattern typeCheckDts
// uses for its eval worker. src/ and dist/ sit at the same depth under
// the package root, so one relative specifier resolves from both.
const bridgeWorkerUrl = new URL('../../../../dist/bin/lib/sync/bridgeWorker.js', import.meta.url)

const spawnBridgeWorker = (
  channel: MessageChannel,
  sab: SharedArrayBuffer,
  execArgv: string[],
): { worker: Worker; port: MessagePort } => {
  // The main-side port is only polled (receiveMessageOnPort) — never let it
  // keep the event loop alive; the worker is unref'd for the same reason.
  channel.port1.unref()
  try {
    return {
      worker: new Worker(bridgeWorkerUrl, {
        workerData: { port: channel.port2, sab },
        transferList: [channel.port2],
        execArgv,
      }),
      port: channel.port1,
    }
  } catch (error) {
    if (
      execArgv.length > 0 &&
      isObj(error) &&
      error.code === 'ERR_WORKER_INVALID_EXEC_ARGV'
    ) {
      // A fresh channel per attempt: the failed spawn may have consumed the
      // transferred port2.
      const retryChannel = new MessageChannel()
      retryChannel.port1.unref()
      return spawnBridgeWorker(retryChannel, sab, [])
    }
    throw error
  }
}

const ensureBridge = (): void => {
  // A dead worker (bug, OOM kill) is replaced on the next call. The exit
  // listener is the liveness signal — note it only fires once the event loop
  // runs again, so a worker that dies mid-burst still costs this call its
  // timeout (the async loader had NO bound at all — a dead loader thread
  // hung the hook promise forever).
  if (workerDead) {
    worker = null
    port = null
    signal = null
    workerError = null
    workerDead = false
  }
  if (worker && port && signal) {
    return
  }
  const sab = new SharedArrayBuffer(4)
  signal = new Int32Array(sab)
  const channel = new MessageChannel()
  // execArgv is INHERITED by worker threads by default. --input-type only
  // applies to --eval/--print/STDIN input, so a parent started with
  // `--input-type=module` (test child processes are spawned that way) would
  // kill this FILE worker at spawn ("--input-type can only be used with
  // string input..."), and every bridge call would block until its timeout.
  // The bridgeWorker is a plain ESM file needing no flags — drop it.
  const execArgv = process.execArgv.filter(a => !a.startsWith('--input-type'))
  // Node rejects V8 flags (--max-old-space-size, --node-snapshot,
  // --secure-heap, ...) and process-affecting flags (--title, ...) in a
  // worker's execArgv with ERR_WORKER_INVALID_EXEC_ARGV — thrown SYNCHRONOUSLY
  // from the constructor. A parent launched through a wrapper that bakes such
  // flags into its command line would take every bridge call down with it, so
  // when the inherited flags are worker-invalid, respawn with none: the
  // bridgeWorker needs no flags of its own (and NODE_OPTIONS from the env is
  // still inherited either way).
  const spawned = spawnBridgeWorker(channel, sab, execArgv)
  worker = spawned.worker
  port = spawned.port
  worker.unref()
  worker.on('error', error => {
    workerError = is.error(error) ? error.message : String(error)
  })
  worker.on('exit', () => {
    workerDead = true
    worker = null
    port = null
    signal = null
  })
  const created = worker
  getBridgeWorkerRegistry().add({ worker: created, port: spawned.port })
  created.on('exit', () => {
    for (const entry of [...getBridgeWorkerRegistry()]) {
      if (entry.worker === created) {
        getBridgeWorkerRegistry().delete(entry)
      }
    }
  })
}

/**
 * Cross-module-copy registry (globalThis): dogfood runs load the bridge
 * module from both dist and src (test files resolve '#lib/...' to src, the
 * runner to dist), and each copy may own a worker on the same thread. The
 * CLI's end-of-run teardown drains the registry so no copy's worker outlives
 * the run with its channel ref'd.
 */
const bridgeWorkerRegistryKey = '__magicTestBridgeWorkers'
interface BridgeRegistryEntry {
  worker: Worker
  port: MessagePort
}
const getBridgeWorkerRegistry = (): Set<BridgeRegistryEntry> => {
  const g = globalThis as Record<string, unknown>
  const existing = g[bridgeWorkerRegistryKey]
  if (existing instanceof Set) {
    return existing
  }
  const registry = new Set<BridgeRegistryEntry>()
  g[bridgeWorkerRegistryKey] = registry
  return registry
}

const closeBridgeEntry = (entry: BridgeRegistryEntry): void => {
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

/**
 * Terminate every bridge worker on this thread and close their channels.
 * Called by the CLI once the run is over: no loader task can arrive after
 * the last import, and a live worker's message channel keeps the event loop
 * ref'd (worker.unref() does not unref the implicit IPC port).
 */
export const teardownBridgeWorkers = (): void => {
  for (const entry of getBridgeWorkerRegistry()) {
    closeBridgeEntry(entry)
  }
  getBridgeWorkerRegistry().clear()
  // reset this copy's state too
  if (port) {
    try {
      port.close()
    } catch {
      // already closed
    }
  }
  if (worker) {
    try {
      void worker.terminate().catch(() => undefined)
    } catch {
      // already dead
    }
  }
  worker = null
  port = null
  signal = null
}

/**
 * Run one task in the bridge worker and block until it completes.
 * Throws on task error, worker death, or timeout — callers surface the
 * message as the import error, exactly like a rejected async hook did.
 */
export const callBridge = <T extends Record<string, unknown>>(task: BridgeTask): T => {
  ensureBridge()
  const portRef = port
  const signalRef = signal
  if (!portRef || !signalRef) {
    // ensureBridge() sets both or throws; the re-check keeps the nulls out
    // of the synchronous protocol instead of casting them away.
    throw new Error('magic-test bridge: worker port unavailable')
  }

  const id = nextId++
  const request: BridgeRequest = { ...task, id }
  const timeoutMs = taskTimeout(task.type)

  const prev = Atomics.load(signalRef, 0)
  portRef.postMessage(request)
  let waitResult = Atomics.wait(signalRef, 0, prev, timeoutMs)

  for (;;) {
    if (waitResult === 'timed-out') {
      throw new Error(
        `magic-test bridge: task "${task.type}" did not complete within ${timeoutMs} ms` +
          (workerError ? ` (worker error: ${workerError})` : ''),
      )
    }
    const message = receiveMessageOnPort(portRef)
    if (!message) {
      // The worker signals only after posting its response, so a wakeup
      // without a queued message means the slot changed underneath us —
      // wait for the next signal instead of spinning.
      waitResult = Atomics.wait(signalRef, 0, Atomics.load(signalRef, 0), timeoutMs)
      continue
    }
    const response = message.message
    if (!isBridgeResponse(response)) {
      // Garbage from the worker — treat like a stale wakeup and keep waiting
      // (the task timeout is the bound).
      waitResult = Atomics.wait(signalRef, 0, Atomics.load(signalRef, 0), timeoutMs)
      continue
    }
    if (response.id !== id) {
      // Stale response from an earlier task that outlived its timeout —
      // skip it and wait for ours.
      waitResult = Atomics.wait(signalRef, 0, Atomics.load(signalRef, 0), timeoutMs)
      continue
    }
    if (response.error) {
      throw new Error(response.error)
    }
    const { id: _id, error: _error, ...result } = response
    // The task's own result fields ride along on the response; T is the
    // caller-declared shape of ITS task type — the generic boundary.
    return result as T
  }
}

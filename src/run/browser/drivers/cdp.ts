import type { V8ScriptCoverage } from '../../../lib/coverage/types.js'

import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

import is from '@magic/types'

import { getPristineGlobal } from '../../../lib/dom/globals.js'
import { isArr, isObj } from '../../../lib/guards.js'

/**
 * CDP driver — the only driver (Chrome/Chromium/Edge all speak CDP).
 *
 * Launches a headless Chromium-family browser with `--remote-debugging-port=0`
 * (OS-assigned port, read back from the `DevToolsActivePort` file in a temp
 * user-data-dir), connects over the Node global `WebSocket`, and drives pages
 * via the flattened-target CDP session model:
 *
 *   Target.createTarget → Target.attachToTarget (flatten) → Runtime.evaluate
 *
 * No puppeteer, no CDP client library — just the protocol over a WebSocket, so
 * the framework stays dependency-light.
 *
 * Validated end-to-end on headless Chromium before this module was written
 * (see the CDP spike that confirmed launch → connect → evaluate works).
 */

export interface CdpPageEvent {
  type: 'console' | 'exception' | 'error'
  text: string
}

export interface CdpPage {
  /** Evaluate an expression in the page; resolves to its JSON value. */
  evaluate<T>(expr: string): Promise<T>
  /** Subscribe to console / exception / log events (for failure dumps). */
  onEvent(cb: (e: CdpPageEvent) => void): void
  /**
   * V8 precise coverage for every script compiled in this page since
   * navigation (only when the page was created with `coverage: true`).
   * The shape is V8's own — the same V8ScriptCoverage the node pipeline
   * consumes from NODE_V8_COVERAGE.
   */
  takeCoverage(): Promise<V8ScriptCoverage[]>
  close(): Promise<void>
}

export interface CdpDriver {
  launch(): Promise<void>
  newPage(url: string, options?: NewPageOptions): Promise<CdpPage>
  close(): Promise<void>
}

export interface CdpDriverOptions {
  /** Browser executable; defaults to discovery via resolveBrowser. */
  executable?: string
  /** Extra flags (e.g. `--use-angle=swiftshader` on GPU-less machines). */
  args?: string[]
  /** Launch without `--headless` (debugging). */
  headed?: boolean
}

export interface NewPageOptions {
  /**
   * Collect V8 precise coverage for the page. The target is created on
   * `about:blank` and the profiler started BEFORE navigating, so every module
   * script the page loads is compiled under the profiler (scripts compiled
   * before `startPreciseCoverage` are not covered).
   */
  coverage?: boolean
}

interface Pending {
  resolve: (v: Record<string, unknown>) => void
  reject: (e: Error) => void
}

/** One CDP wire message (response or event); fields are all optional. */
interface CdpMessage {
  id?: number
  error?: { message: string }
  result?: unknown
  method?: string
  sessionId?: string
  params?: Record<string, unknown>
}

/** A non-empty string, or undefined (wire values are `unknown` until proven). */
const wireStr = (v: unknown): string | undefined => (is.string(v) && v ? v : undefined)

/** Validate a decoded V8 script-coverage entry (only the fields we consume). */
const isScriptCoverage = (v: unknown): v is V8ScriptCoverage =>
  isObj(v) &&
  (is.str(v.scriptId) || is.number(v.scriptId)) &&
  is.str(v.url) &&
  Array.isArray(v.functions)

/**
 * Map one CDP event message onto the surfaced page-event shape, or null when
 * the event is not one we surface. Pure — events arrive tagged with their
 * flattened-session id and are routed to that page's listeners.
 */
const cdpEventToPageEvent = (msg: {
  method?: string
  params?: Record<string, unknown>
}): CdpPageEvent | null => {
  if (msg.method === 'Runtime.consoleAPICalled') {
    const rawArgs = msg.params?.args
    const args = isArr(rawArgs) ? rawArgs : []
    const text = args.map(a => (isObj(a) ? String(a.value ?? '') : '')).join(' ')
    return { type: 'console', text }
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const details = msg.params?.exceptionDetails
    const exception = isObj(details) ? details.exception : undefined
    const text =
      wireStr(isObj(exception) ? exception.description : undefined) ??
      wireStr(isObj(details) ? details.text : undefined) ??
      'exception'
    return { type: 'exception', text }
  }
  if (msg.method === 'Log.entryAdded') {
    const entry = msg.params?.entry
    if (isObj(entry) && entry.level === 'error') {
      return { type: 'error', text: wireStr(entry.text) ?? '' }
    }
  }
  return null
}

/**
 * The REAL WebSocket constructor.
 *
 * The unit runner installs happy-dom's window over globalThis, which replaces
 * WebSocket (and fetch) with emulations that cannot talk to a real CDP
 * endpoint. globals.ts stashes the Node-native value before replacing it —
 * prefer that; fall back to the current global when no DOM build happened.
 */
const realWebSocket = (): typeof WebSocket =>
  getPristineGlobal<typeof WebSocket>('WebSocket') ?? WebSocket

/**
 * Node-native globals the CDP transport needs, swapped in for the driver's
 * lifetime (install on launch, restore on close).
 *
 * Why a swap instead of just using the pristine WebSocket:
 *  - undici's WebSocket dispatches events through the GLOBAL `queueMicrotask`
 *    (happy-dom's queue never drains -> 'open'/'message' never fire) and
 *    constructs events with the GLOBAL `Event` (happy-dom's Event fails
 *    Node's internal brand check -> dispatch throws).
 *  - The swap window is the browser phase, which runs in its OWN worker
 *    thread (browserWorker.ts) CONCURRENTLY with the node suites: that
 *    thread's globalThis is never polluted by happy-dom, and the swap never
 *    reaches the main thread's node tests. close() restores.
 *
 * One driver per run is the design (a single browser serves all files);
 * the guard makes a second install a no-op rather than corrupting the save.
 */
const PRISTINE_GLOBAL_KEYS = ['WebSocket', 'Event', 'queueMicrotask'] as const
let savedGlobals: Array<[string, unknown]> | null = null

const installPristineGlobals = (): void => {
  if (savedGlobals) {
    return
  }
  savedGlobals = []
  for (const key of PRISTINE_GLOBAL_KEYS) {
    const pristine = getPristineGlobal(key)
    if (pristine === undefined) {
      continue
    }
    const target = globalThis as Record<string, unknown>
    if (target[key] === pristine) {
      continue
    }
    savedGlobals.push([key, target[key]])
    target[key] = pristine
  }
}

const restoreGlobals = (): void => {
  if (!savedGlobals) {
    return
  }
  const target = globalThis as Record<string, unknown>
  for (const [key, value] of savedGlobals) {
    target[key] = value
  }
  savedGlobals = null
}

const DEFAULT_FLAGS = ['--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage']

/** Launch a headless Chromium-family browser and expose CDP pages. */
export const createCdpDriver = (options: CdpDriverOptions = {}): CdpDriver => {
  let proc: ChildProcess | null = null
  let ws: WebSocket | null = null
  let nextId = 0
  const pending = new Map<number, Pending>()
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-test-browser-'))

  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      if (!ws || ws.readyState !== 1 /* OPEN */) {
        reject(new Error('CDP websocket is not open'))
        return
      }
      const id = ++nextId
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })

  const launch = async (): Promise<void> => {
    if (!options.executable) {
      throw new Error('CdpDriver: an executable path is required (resolveBrowser first)')
    }
    installPristineGlobals()
    const args = [
      '--remote-debugging-port=0',
      ...(options.headed ? [] : ['--headless=new']),
      ...DEFAULT_FLAGS,
      ...(options.args || []),
      `--user-data-dir=${tmpDir}`,
      'about:blank',
    ]
    proc = spawn(options.executable, args, { stdio: 'ignore' })

    // Wait for the OS-assigned debugging port.
    const portFile = path.join(tmpDir, 'DevToolsActivePort')
    let port = ''
    for (let i = 0; i < 100; i++) {
      if (fs.existsSync(portFile)) {
        const first = fs.readFileSync(portFile, 'utf8').trim().split('\n')[0]
        if (first) {
          port = first
          break
        }
      }
      await new Promise(r => setTimeout(r, 100))
    }
    if (!port) {
      throw new Error(`CdpDriver: browser did not open a debugging port (${options.executable})`)
    }

    // NOTE: deliberately NOT global fetch — the unit runner installs
    // happy-dom's window.fetch onto globalThis (same-origin enforced), which
    // blocks this loopback request. node:http is immune to that shim.
    const version = await new Promise<Record<string, unknown>>((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${port}/json/version`, res => {
          const chunks: Buffer[] = []
          res.on('data', c => chunks.push(c))
          res.on('end', () => {
            try {
              resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
            } catch (e) {
              reject(e)
            }
          })
        })
        .on('error', reject)
    })
    const wsUrl = wireStr(version.webSocketDebuggerUrl)
    if (!wsUrl) {
      throw new Error('CdpDriver: /json/version did not report a webSocketDebuggerUrl')
    }

    const WS = realWebSocket()
    ws = new WS(wsUrl)
    await new Promise<void>((resolve, reject) => {
      const fail = setTimeout(
        () => reject(new Error('CdpDriver: websocket connect timed out')),
        10_000,
      )
      ws!.addEventListener(
        'open',
        () => {
          clearTimeout(fail)
          resolve()
        },
        { once: true },
      )
      ws!.addEventListener(
        'error',
        () => {
          clearTimeout(fail)
          reject(new Error('CdpDriver: websocket failed'))
        },
        { once: true },
      )
    })

    ws.addEventListener('message', (ev: MessageEvent) => {
      const msg: CdpMessage = JSON.parse(String(ev.data))
      if (msg.id !== undefined) {
        const entry = pending.get(msg.id)
        if (entry) {
          pending.delete(msg.id)
          if (msg.error) {
            entry.reject(new Error(msg.error.message))
          } else {
            entry.resolve(isObj(msg.result) ? msg.result : {})
          }
        }
      }
      // Events (console/exception/log) are surfaced per-page via onEvent,
      // routed by the flattened-session id (several pages run at once).
      if (msg.method && msg.sessionId) {
        const pageEvent = cdpEventToPageEvent(msg)
        if (pageEvent) {
          const listeners = pageListeners.get(msg.sessionId)
          if (listeners) {
            for (const cb of listeners) {
              cb(pageEvent)
            }
          }
        }
      }
    })
  }

  /**
   * Per-page event listeners, keyed by flattened-session id. Multiple pages
   * run concurrently (one browser, several targets); each page's
   * console/exception/log events arrive tagged with its sessionId and are
   * routed here.
   */
  const pageListeners = new Map<string, Array<(e: CdpPageEvent) => void>>()

  const newPage = async (url: string, options: NewPageOptions = {}): Promise<CdpPage> => {
    if (!ws) {
      throw new Error('CdpDriver: launch() before newPage()')
    }
    // Coverage pages: blank target first, profiler on, THEN navigate — so the
    // profiler sees every script compilation (see NewPageOptions.coverage).
    const created = await send('Target.createTarget', {
      url: options.coverage ? 'about:blank' : url,
    })
    const targetId = wireStr(created.targetId)
    if (!targetId) {
      throw new Error('CdpDriver: Target.createTarget returned no targetId')
    }
    const attached = await send('Target.attachToTarget', { targetId, flatten: true })
    const sessionId = wireStr(attached.sessionId)
    if (!sessionId) {
      throw new Error('CdpDriver: Target.attachToTarget returned no sessionId')
    }

    if (options.coverage) {
      await send('Profiler.enable', {}, sessionId)
      await send('Profiler.startPreciseCoverage', { detailed: true }, sessionId)
      await send('Page.navigate', { url }, sessionId)
    }

    const listeners: Array<(e: CdpPageEvent) => void> = []
    pageListeners.set(sessionId, listeners)

    // Enable the domains that emit the events we surface.
    await send('Runtime.enable', {}, sessionId).catch(() => {})
    await send('Log.enable', {}, sessionId).catch(() => {})

    return {
      evaluate: async <T>(expr: string): Promise<T> => {
        const res = await send(
          'Runtime.evaluate',
          { expression: expr, returnByValue: true, awaitPromise: true },
          sessionId,
        )
        // returnByValue: the protocol's `value` IS the JSON value — the `as T`
        // is the generic boundary the caller declares for its expression.
        const result = res.result
        if (isObj(result) && 'value' in result) {
          return result.value as T
        }
        throw new Error(
          (isObj(result) ? wireStr(result.description) : undefined) ?? 'evaluate returned no value',
        )
      },
      onEvent: cb => {
        listeners.push(cb)
      },
      takeCoverage: async (): Promise<V8ScriptCoverage[]> => {
        if (!options.coverage) {
          return []
        }
        // send() resolves with the envelope's `result`, which for this
        // command IS `{ result: [scripts] }` — take its `.result` once.
        const res = await send('Profiler.takePreciseCoverage', {}, sessionId)
        const scripts = res.result
        return isArr(scripts) ? scripts.filter(isScriptCoverage) : []
      },
      close: async () => {
        pageListeners.delete(sessionId)
        await send('Target.closeTarget', { targetId }).catch(() => {})
      },
    }
  }

  const close = async (): Promise<void> => {
    try {
      ws?.close()
    } catch {
      // already closed
    }
    ws = null
    restoreGlobals()
    if (proc && proc.exitCode === null) {
      proc.kill()
    }
    // Best effort: the browser may still be flushing its profile dir, which
    // makes a synchronous rm race (ENOTEMPTY) — cleanup must never throw.
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    } catch {
      // leftover temp dir — harmless
    }
  }

  return { launch, newPage, close }
}

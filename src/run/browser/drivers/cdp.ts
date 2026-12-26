import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
  close(): Promise<void>
}

export interface CdpDriver {
  launch(): Promise<void>
  newPage(url: string): Promise<CdpPage>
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

interface Pending {
  resolve: (v: Record<string, unknown>) => void
  reject: (e: Error) => void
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
      if (!ws || ws.readyState !== WebSocket.OPEN) {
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

    const res = await fetch(`http://127.0.0.1:${port}/json/version`)
    const { webSocketDebuggerUrl } = (await res.json()) as { webSocketDebuggerUrl: string }

    ws = new WebSocket(webSocketDebuggerUrl)
    await new Promise<void>((resolve, reject) => {
      ws!.addEventListener('open', () => resolve(), { once: true })
      ws!.addEventListener('error', () => reject(new Error('CdpDriver: websocket failed')), {
        once: true,
      })
    })

    ws.addEventListener('message', (ev: MessageEvent) => {
      const msg = JSON.parse(String(ev.data)) as {
        id?: number
        error?: { message: string }
        result?: unknown
        method?: string
        params?: Record<string, unknown>
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id)!
        pending.delete(msg.id)
        if (msg.error) {
          reject(new Error(msg.error.message))
        } else {
          resolve((msg.result || {}) as Record<string, unknown>)
        }
      }
      // Events (console/exception/log) are surfaced per-page via onEvent.
      if (msg.method && eventBus) {
        eventBus(msg)
      }
    })
  }

  // A single event sink is enough for the first cut (one active page at a time).
  let eventBus: ((msg: { method?: string; params?: Record<string, unknown> }) => void) | null = null

  const newPage = async (url: string): Promise<CdpPage> => {
    if (!ws) {
      throw new Error('CdpDriver: launch() before newPage()')
    }
    const created = await send('Target.createTarget', { url })
    const targetId = created.targetId as string
    const attached = await send('Target.attachToTarget', { targetId, flatten: true })
    const sessionId = attached.sessionId as string

    const listeners: Array<(e: CdpPageEvent) => void> = []
    eventBus = msg => {
      if (msg.method === 'Runtime.consoleAPICalled') {
        const args = (msg.params?.args as Array<{ value?: unknown }>) || []
        const text = args.map(a => String(a.value ?? '')).join(' ')
        for (const cb of listeners) {
          cb({ type: 'console', text })
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails as {
          text?: string
          exception?: { description?: string }
        }
        const text = d?.exception?.description || d?.text || 'exception'
        for (const cb of listeners) {
          cb({ type: 'exception', text })
        }
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params?.entry as { text?: string; level?: string }
        if (e?.level === 'error') {
          for (const cb of listeners) {
            cb({ type: 'error', text: e.text || '' })
          }
        }
      }
    }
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
        const result = res.result as { value?: T; description?: string } | undefined
        if (result && 'value' in (result as object)) {
          return result.value as T
        }
        throw new Error(result?.description || 'evaluate returned no value')
      },
      onEvent: cb => {
        listeners.push(cb)
      },
      close: async () => {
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
    if (proc && proc.exitCode === null) {
      proc.kill()
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  return { launch, newPage, close }
}

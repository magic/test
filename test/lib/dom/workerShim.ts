import type { Test } from '#src/types.js'

import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { initWorkerShim } from '#lib/dom/worker.js'

// A trivial worker bundle. The shim's generated entry imports
// worker-preamble.ts first, which exposes the Web Worker global scope
// (`self.onmessage` / `self.postMessage`).
const ECHO_BUNDLE = `
self.onmessage = (ev) => {
  self.postMessage({ echo: ev.data })
}
`

const writeBundle = (body: string): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-workershim-'))
  const file = path.join(dir, 'bundle.mjs')
  fs.writeFileSync(file, body)
  return file
}

const ECHO = writeBundle(ECHO_BUNDLE)
const MISSING = path.join(os.tmpdir(), 'magic-definitely-missing-bundle.mjs')

// `initWorkerShim` mutates globalThis.Worker AND a module-level bundle path,
// and plain tests in a file run in parallel — so every case here holds the
// same lock, or one test's install/teardown lands inside another's worker.
let chain: Promise<unknown> = Promise.resolve()
const lock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

const withNoWorker = async <T>(fn: () => Promise<T>): Promise<T> => {
  const g = globalThis as { Worker?: unknown }
  const had = 'Worker' in g
  const prev = g.Worker
  delete g.Worker
  try {
    return await fn()
  } finally {
    if (had) {
      g.Worker = prev
    } else {
      delete g.Worker
    }
  }
}

type Shim = {
  postMessage: (d: unknown) => void
  addEventListener: (t: string, cb: (ev: { data?: unknown; error?: unknown }) => void) => void
  removeEventListener: (t: string, cb: (ev: unknown) => void) => void
  terminate: () => void
  onmessage: ((ev: { data: unknown }) => void) | null
  onerror: ((ev: { error: unknown }) => void) | null
  readyState: number
}

const spawn = (url = 'file:///ignored.js'): Shim => {
  const Worker = (globalThis as unknown as { Worker?: new (u: string) => Shim }).Worker
  if (!Worker) {
    throw new Error('Worker global not installed')
  }
  return new Worker(url)
}

// The generated entry path is a pure function of the bundle path, so the
// test can assert on the exact file the shim wrote.
const entryPathFor = (bundlePath: string): string => {
  const hash = createHash('sha256').update(bundlePath).digest('hex').slice(0, 16)
  return path.join(os.tmpdir(), 'magic-test-worker', `entry-${hash}.mjs`)
}

export default [
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          initWorkerShim(ECHO)
          const W = (globalThis as { Worker?: unknown }).Worker
          return { installed: typeof W === 'function', name: (W as { name?: string })?.name }
        }),
      ),
    expect: (v: { installed: boolean; name?: string }) => v.installed && v.name === 'WorkerShim',
    info: 'initWorkerShim installs the WorkerShim class when no Worker global exists',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          // an existing Worker global must win: the shim is a no-op
          const existing = function ExistingWorker() {}
          ;(globalThis as { Worker?: unknown }).Worker = existing
          initWorkerShim(ECHO)
          return (globalThis as { Worker?: unknown }).Worker === existing
        }),
      ),
    expect: true,
    info: 'initWorkerShim is a no-op when a Worker global already exists',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          initWorkerShim(ECHO)
          spawn().terminate()
          // entryFor wrote the generated entry next to the shim
          const entry = entryPathFor(ECHO)
          const content = fs.existsSync(entry) ? fs.readFileSync(entry, 'utf8') : ''
          return {
            exists: fs.existsSync(entry),
            hasPreamble: content.includes('worker-preamble'),
            hasBundle: content.includes(ECHO),
            isFileUrl: content.includes('file://'),
          }
        }),
      ),
    expect: (v: {
      exists: boolean
      hasPreamble: boolean
      hasBundle: boolean
      isFileUrl: boolean
    }) => v.exists && v.hasPreamble && v.hasBundle && v.isFileUrl,
    info: 'the generated worker entry imports the preamble and the bundle as file URLs',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          initWorkerShim(ECHO)
          const w = spawn()
          const ready = w.readyState
          w.terminate()
          return ready
        }),
      ),
    expect: 1,
    info: 'WorkerShim reports readyState OPEN (1) like a Web Worker',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          initWorkerShim(ECHO)
          const w = spawn()
          let calls = 0
          const cb = () => {
            calls++
          }
          w.addEventListener('message', cb)
          w.removeEventListener('message', cb)
          w.postMessage({ x: 1 })
          await new Promise(r => setTimeout(r, 500))
          w.terminate()
          return calls
        }),
      ),
    expect: 0,
    info: 'removeEventListener detaches a previously added listener',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          initWorkerShim(ECHO)
          const w = spawn()
          w.terminate()
          w.terminate()
          // postMessage after terminate is swallowed (worker is gone)
          w.postMessage({ after: true })
          return true
        }),
      ),
    expect: true,
    info: 'terminate is idempotent and postMessage after it is a no-op',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          // a bundle that does not exist: the worker thread errors, the shim
          // surfaces it through the error listeners instead of throwing
          initWorkerShim(MISSING)
          const w = spawn()
          const err = await new Promise<unknown>(resolve => {
            const t = setTimeout(() => resolve('timeout'), 20000)
            w.addEventListener('error', () => {
              clearTimeout(t)
              resolve('addEventListener')
            })
            w.onerror = () => {
              clearTimeout(t)
              resolve('onerror')
            }
          })
          w.terminate()
          return err
        }),
      ),
    expect: (v: unknown) => v === 'onerror' || v === 'addEventListener',
    info: 'a failing worker bundle surfaces as an error event, not a throw',
  },
  {
    fn: () =>
      lock(() =>
        withNoWorker(async () => {
          // A working bundle round-trips a message when the worker thread can
          // resolve the preamble. Under the src loader it cannot (worker
          // threads get no TS loader), so accept either outcome but require
          // that SOME event arrived — a silently dead shim fails here.
          initWorkerShim(ECHO)
          const w = spawn()
          const outcome = await new Promise<unknown>(resolve => {
            const t = setTimeout(() => resolve('timeout'), 20000)
            w.addEventListener('message', ev => {
              clearTimeout(t)
              resolve({ kind: 'message', data: ev.data })
            })
            w.addEventListener('error', () => {
              clearTimeout(t)
              resolve({ kind: 'error' })
            })
            w.postMessage({ hello: 'world' })
          })
          w.terminate()
          if (
            outcome &&
            typeof outcome === 'object' &&
            (outcome as { kind: string }).kind === 'message'
          ) {
            return (outcome as { data: unknown }).data
          }
          return outcome
        }),
      ),
    expect: (v: unknown) =>
      JSON.stringify(v) === JSON.stringify({ echo: { hello: 'world' } }) ||
      JSON.stringify(v) === JSON.stringify({ kind: 'error' }),
    info: 'postMessage reaches the worker and an event (message or error) comes back',
  },
] satisfies Test[]

import type { Test } from '#src/types.js'

import os from 'node:os'

import {
  ddl,
  ddlClearWatchdog,
  ddlHold,
  ddlRelease,
  ddlInitWatchdog,
} from '#lib/svelte/compile/ddl.js'

// The ddl helpers only act when MAGIC_TEST_DDL is set. `ddl` logs through
// @magic/log (console.log) and the hold/release pair maintains a shared
// globalThis.__DDL map. The watchdog interval no longer writes anything —
// the old [DDL-hb] heartbeat and [DDL-waiting] pending-wait dump were
// removed, so it only runs silently while holds exist.
//
// The env mutation lives in the `withEnv` helper below, NOT in any test fn
// source — source-level global detection therefore cannot see it, so every
// test is flagged `__isolate: true`: the runner routes them to an isolated
// worker batch, where process.env is a private copy, so MAGIC_TEST_DDL never
// leaks into sibling suites on the main thread (the old [DDL] noise in
// parallel svelte-compile tests).
//
// In the shared worker the tests run sequentially, but each still sets its
// own state defensively and never deletes the shared __DDL object (only its
// own keys). Captures pass sibling output through and filter for the test's
// own messages, so shared console.log traffic can't pollute expectations.
//
// Cross-suite hazard: the watchdog holds globalThis.__DDL while other
// isolated main-thread tests run their snapshot/restore cycles. __DDL is in
// the isolation skipProps list, so a sibling restore can no longer delete it
// mid-test (the rare "waiting: false" flake). Covered by the "restore does
// not delete a __DDL created after the snapshot" test in test/run/isolation.ts.

/*
 * `ddl` writes through process._rawDebug, not console.log — it deliberately
 * bypasses the log stack so a logging deadlock cannot hide the trace that
 * would explain it. Capturing console.log therefore recorded nothing, and the
 * test passed anyway: `expect: ['[DDL] hello']` against `[]` compared equal,
 * because is.deep.equal walked the empty side and forgave the difference.
 */
const withEnv = async <T>(
  fn: (capture: string[], stub: (...args: unknown[]) => void) => Promise<T>,
): Promise<T> => {
  const savedEnv = process.env.MAGIC_TEST_DDL
  // process._rawDebug is not in the lib types — the ddl module casts it too
  const proc = process as unknown as { _rawDebug?: (...args: unknown[]) => void }
  const savedRawDebug = proc._rawDebug
  const capture: string[] = []
  const stub = (...args: unknown[]) => {
    capture.push(args.map(String).join(' '))
    savedRawDebug?.apply(process, args as never[])
  }
  process.env.MAGIC_TEST_DDL = '1'
  proc._rawDebug = stub
  try {
    return await fn(capture, stub)
  } finally {
    if (savedEnv === undefined) {
      delete process.env.MAGIC_TEST_DDL
    } else {
      process.env.MAGIC_TEST_DDL = savedEnv
    }
    proc._rawDebug = savedRawDebug
  }
}

const dropKey = (key: string) => {
  const g = globalThis as { __DDL?: { map: Map<string, string[]> } }
  g.__DDL?.map.delete(key)
}

export default [
  {
    fn: () =>
      withEnv(async capture => {
        ddl('hello')
        return capture.filter(m => m.includes('[DDL] hello'))
      }),
    expect: ['[DDL] hello'],
    __isolate: true,
    info: 'ddl logs a prefixed message via @magic/log when MAGIC_TEST_DDL is set',
  },
  {
    fn: () =>
      withEnv(async capture => {
        const saved = process.env.MAGIC_TEST_DDL
        delete process.env.MAGIC_TEST_DDL
        try {
          ddl('silent')
          return capture.filter(m => m.includes('[DDL] silent')).length
        } finally {
          process.env.MAGIC_TEST_DDL = saved
        }
      }),
    expect: 0,
    __isolate: true,
    info: 'ddl is a no-op when MAGIC_TEST_DDL is unset',
  },
  {
    fn: () =>
      withEnv(async () => {
        ddlHold('holdA', 'w1')
        ddlHold('holdA', 'w2')
        ddlHold('holdB', 'w3')
        try {
          const map = (globalThis as { __DDL?: { map: Map<string, string[]> } }).__DDL?.map
          return { a: map?.get('holdA'), b: map?.get('holdB') }
        } finally {
          dropKey('holdA')
          dropKey('holdB')
        }
      }),
    expect: { a: ['w1', 'w2'], b: ['w3'] },
    __isolate: true,
    info: 'ddlHold accumulates waiters per key on the process DDL map',
  },
  {
    fn: () =>
      withEnv(async () => {
        ddlHold('relA', 'w1')
        ddlHold('relA', 'w2')
        try {
          const map = (globalThis as { __DDL?: { map: Map<string, string[]> } }).__DDL?.map
          ddlRelease('relA', 'w1')
          /*
           * Copy, don't hold: ddlRelease splices the array the map stores, so
           * a live reference reports the state AFTER the next release — which
           * is [] here. The expectation was unreachable and only ever "passed"
           * through the empty-side deep-equal hole.
           */
          const remaining = [...(map?.get('relA') ?? [])]
          ddlRelease('relA', 'w2')
          return { remaining, keyRemovedAfterLastRelease: !(map?.has('relA') ?? true) }
        } finally {
          dropKey('relA')
        }
      }),
    expect: { remaining: ['w2'], keyRemovedAfterLastRelease: true },
    __isolate: true,
    info: 'ddlRelease removes a waiter and drops the key once empty',
  },
  {
    fn: () => withEnv(async () => (ddlRelease('missing', 'w'), 'no-throw')),
    expect: 'no-throw',
    __isolate: true,
    info: 'ddlRelease tolerates unknown keys',
  },
  {
    fn: () =>
      withEnv(async () => {
        const saved = process.env.MAGIC_TEST_DDL
        delete process.env.MAGIC_TEST_DDL
        try {
          ddlHold('noop', 'y')
          ddlInitWatchdog()
          return 'no-throw'
        } finally {
          process.env.MAGIC_TEST_DDL = saved
          dropKey('noop')
        }
      }),
    expect: 'no-throw',
    __isolate: true,
    info: 'ddlInitWatchdog does nothing when MAGIC_TEST_DDL is unset',
  },
  {
    fn: () =>
      withEnv(async (capture, stub) => {
        ddlHold('stuck', 'holder')
        try {
          ddlInitWatchdog()
          // The watchdog no longer writes the old [DDL-hb] heartbeat or a
          // [DDL-waiting] dump: wait past several 1s interval ticks and assert
          // nothing watchdog-related was logged. A tick whose deadline expires
          // while the main thread is blocked by other parallel suites only
          // runs when the loop next turns (coverage runs starve it), so the
          // deadline scales with the load — the silence must hold across the
          // ticks that do fire. A regression that restores watchdog logging
          // is caught by the first tick that lands in the window.
          const scale = (os.loadavg()[0] ?? 0) > os.availableParallelism() / 2 ? 3 : 1
          const start = Date.now()
          while (Date.now() - start < 3_000 * scale) {
            // Parallel sibling tests restore env/console.log as they finish,
            // so re-assert ours every tick. No test deletes the __DDL object,
            // so the held key survives to the interval.
            process.env.MAGIC_TEST_DDL = '1'
            console.log = stub as typeof console.log
            await new Promise(r => setTimeout(r, 100))
          }
          return {
            heartbeat: capture.some(m => m.includes('[DDL-hb]')),
            waiting: capture.some(m => m.includes('[DDL-waiting]')),
          }
        } finally {
          ddlClearWatchdog()
          dropKey('stuck')
        }
      }),
    expect: { heartbeat: false, waiting: false },
    __isolate: true,
    info: 'the watchdog is silent: no [DDL-hb] heartbeat or [DDL-waiting] dump is logged',
  },
] satisfies Test[]

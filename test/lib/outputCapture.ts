import type { TestCollectionObject } from '@magic/test'

import {
  beginOutputCapture,
  endOutputCapture,
  isOutputCaptureActive,
  isOutputCaptureMode,
  runCaptured,
  runCapturedHook,
} from '#lib/outputCapture.js'

/**
 * The suite patches process-wide state (console, process.stdout, env), so
 * the test bodies run one at a time through a chain lock: plain tests in a
 * file run parallel on the main thread, and overlapping capture sessions
 * would race the assertions. The env (MAGIC_TEST_FAILED_ONLY) is set once
 * per file in beforeAll and restored in afterAll; tests that need capture
 * mode OFF unset it locally and restore it in a finally.
 *
 * Assertions never assume the process is unpatched after a session ends -
 * the runner itself may hold an outer capture scope (when the repo's own
 * suite runs with --failed-only) - so "patched" checks compare the state
 * before/after instead of comparing function identities.
 */
let chain: Promise<unknown> = Promise.resolve()
const lock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

let prevFailedOnly: string | undefined
let prevVerbose: string | undefined

const beforeAll = (): void => {
  prevFailedOnly = process.env.MAGIC_TEST_FAILED_ONLY
  prevVerbose = process.env.MAGIC_TEST_VERBOSE
  process.env.MAGIC_TEST_FAILED_ONLY = '1'
  delete process.env.MAGIC_TEST_VERBOSE
}

const afterAll = (): void => {
  if (prevFailedOnly === undefined) {
    delete process.env.MAGIC_TEST_FAILED_ONLY
  } else {
    process.env.MAGIC_TEST_FAILED_ONLY = prevFailedOnly
  }
  if (prevVerbose === undefined) {
    delete process.env.MAGIC_TEST_VERBOSE
  } else {
    process.env.MAGIC_TEST_VERBOSE = prevVerbose
  }
}

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 1))

const isStr = (v: unknown): v is string => typeof v === 'string'

export default {
  beforeAll,
  afterAll,
  tests: [
    {
      fn: () =>
        lock(async () => {
          // the only tests that need capture mode OFF: temporarily unset the
          // env (beforeAll set it), check, restore
          const prev = process.env.MAGIC_TEST_FAILED_ONLY
          delete process.env.MAGIC_TEST_FAILED_ONLY
          try {
            const modeOff = isOutputCaptureMode()
            // beginOutputCapture() is then a no-op passthrough
            const session = beginOutputCapture()
            const value = await runCaptured(session, async () => 42)
            return { modeOff, sessionNull: session === null, value }
          } finally {
            process.env.MAGIC_TEST_FAILED_ONLY = prev
          }
        }),
      expect: (v: { modeOff: boolean; sessionNull: boolean; value: number }) =>
        v.modeOff === false && v.sessionNull === true && v.value === 42,
      info: 'outside failed-only mode capture is a passthrough (no session, value untouched)',
    },
    {
      fn: () =>
        lock(async () => {
          const modeOn = isOutputCaptureMode()
          const patchedBefore = isOutputCaptureActive()
          const session = beginOutputCapture()
          const sessionOk = session !== null
          if (!session) {
            throw new Error('expected an active output capture session')
          }
          const value = await runCaptured(session, async () => {
            console.log('hello from the session')
            process.stdout.write('and from stdout\n')
            return 'done'
          })
          const captured = session.buffer.join('')
          const patchedDuring = isOutputCaptureActive()
          endOutputCapture(session)
          return {
            modeOn,
            patchedBefore,
            sessionOk,
            value,
            captured,
            patchedDuring,
            // ending the last open scope restores the streams; an OUTER
            // runner scope (repo's own --failed-only run) keeps them patched,
            // so the invariant is: back to the pre-test state
            patchedAfter: isOutputCaptureActive(),
          }
        }),
      expect: (v: {
        modeOn: boolean
        patchedBefore: boolean
        sessionOk: boolean
        value: string
        captured: string
        patchedDuring: boolean
        patchedAfter: boolean
      }) =>
        v.modeOn === true &&
        v.sessionOk === true &&
        v.value === 'done' &&
        v.captured.includes('hello from the session') &&
        v.captured.includes('and from stdout') &&
        v.patchedDuring === true &&
        v.patchedAfter === v.patchedBefore,
      info: 'console/stdout writes inside the scope are captured; streams patched while active',
    },
    {
      fn: () =>
        lock(async () => {
          // two PARALLEL scopes must attribute their output exactly
          const sessionA = beginOutputCapture()
          const sessionB = beginOutputCapture()
          if (!sessionA || !sessionB) {
            throw new Error('expected two active output capture sessions')
          }

          const [a, b] = await Promise.all([
            runCaptured(sessionA, async () => {
              console.log('A-start')
              await tick()
              console.log('A-end')
              return 'a'
            }),
            runCaptured(sessionB, async () => {
              console.log('B-start')
              await tick()
              console.log('B-end')
              return 'b'
            }),
          ])

          endOutputCapture(sessionA)
          endOutputCapture(sessionB)

          const outA = sessionA.buffer.join('')
          const outB = sessionB.buffer.join('')
          return {
            a,
            b,
            aClean: outA.includes('A-start') && outA.includes('A-end') && !outA.includes('B-'),
            bClean: outB.includes('B-start') && outB.includes('B-end') && !outB.includes('A-'),
          }
        }),
      expect: (v: { a: string; b: string; aClean: boolean; bClean: boolean }) =>
        v.a === 'a' && v.b === 'b' && v.aClean && v.bClean,
      info: 'parallel capture scopes attribute their own output only (AsyncLocalStorage)',
    },
    {
      fn: () =>
        lock(async () => {
          // writes OUTSIDE any scope must pass through to the real stream
          const originalLog = console.log
          let passthroughCalls = 0
          const spy = (...args: unknown[]): void => {
            passthroughCalls++
            originalLog(...(args as Parameters<typeof console.log>))
          }
          console.log = spy as typeof console.log

          const session = beginOutputCapture()
          if (!session) {
            throw new Error('expected an active output capture session')
          }
          endOutputCapture(session)

          console.log('outside any scope')
          const captured = session.buffer.join('')

          console.log = originalLog
          return { passthroughCalls, captured }
        }),
      expect: (v: { passthroughCalls: number; captured: string }) =>
        v.passthroughCalls === 1 && v.captured === '',
      info: 'writes outside a capture scope pass through uncaptured',
    },
    {
      fn: () =>
        lock(async () =>
          runCapturedHook(async () => {
            console.log('hook noise, dropped on success')
            return 'hook-value'
          }),
        ),
      expect: 'hook-value',
      info: 'runCapturedHook returns the hook value (output dropped on success)',
    },
    {
      fn: () =>
        lock(async () => {
          // a throwing hook rethrows, and its captured output is flushed
          // (returned AND written) with a header
          let threw = false
          let flushed: string | null = null
          try {
            await runCapturedHook(async () => {
              console.log('hook noise on failure')
              throw new Error('hook boom')
            }, 'test hook')
          } catch {
            threw = true
          }
          // endOutputCapture's flush return is exercised directly here:
          const session = beginOutputCapture()
          await runCaptured(session, async () => {
            console.log('direct flush noise')
          })
          flushed = endOutputCapture(session, { flush: true, label: 'direct' })
          return { threw, flushed }
        }),
      expect: (v: { threw: boolean; flushed: string | null }) =>
        v.threw === true &&
        isStr(v.flushed) &&
        v.flushed.includes('[captured output of failing tests: direct]') &&
        v.flushed.includes('direct flush noise'),
      info: 'a throwing hook rethrows; endOutputCapture({flush}) returns the flushed chunk with header',
    },
  ],
} satisfies TestCollectionObject

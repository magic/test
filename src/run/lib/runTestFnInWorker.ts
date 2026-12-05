import type { WrappedTest, CleanupFunction } from '../../types.js'

import is from '@magic/types'

import { toCleanError } from '../../lib/index.js'
import { isolation } from '../isolation.js'
import { runTestCore } from './runTestCore.js'

/** Worker path has no mounted component: fn is called with an empty context. */
type WorkerTestFn = (...args: unknown[]) => unknown

type RunFnResult = {
  result: unknown
  pass: boolean
  exp: unknown
  expString: unknown
  afterCleanupError: unknown
  afterError: unknown
  duration?: number
}

/**
 * Worker-side test execution: runs `before`, the shared runTestCore (fn +
 * expectation + timeout + after), and `afterCleanup` outside the isolation
 * scope. No error logging — worker output is not visible in the parent.
 */
export const runTestFnInWorker = async (test: WrappedTest, key: string): Promise<RunFnResult> => {
  const { before } = test

  let afterCleanupError = null

  const isolatedResult = await isolation.executeIsolated(key, async () => {
    let afterCleanup
    let innerAfterCleanupError = null

    if (is.function(before) || is.promise(before)) {
      try {
        const result = is.function(before) ? await before(test) : await before
        if (is.function(result)) {
          afterCleanup = result as CleanupFunction
        }
      } catch (e) {
        innerAfterCleanupError = toCleanError(e)
      }
    }

    const core = await runTestCore({
      key,
      test,
      invoke: () =>
        is.function(test.fn)
          ? Promise.resolve((test.fn as WorkerTestFn)({}))
          : Promise.resolve(test.fn),
    })

    return {
      result: core.result,
      pass: core.pass,
      exp: core.exp,
      expString: core.expString,
      afterCleanup,
      afterCleanupError: innerAfterCleanupError,
      afterError: core.afterError,
      duration: core.duration,
    }
  })

  if (isolatedResult.afterCleanup) {
    try {
      await isolatedResult.afterCleanup()
    } catch (e) {
      afterCleanupError = toCleanError(e)
    }
  }

  return {
    result: isolatedResult.result,
    pass: isolatedResult.pass,
    exp: isolatedResult.exp,
    expString: isolatedResult.expString,
    afterCleanupError: isolatedResult.afterCleanupError || afterCleanupError,
    afterError: isolatedResult.afterError,
    duration: isolatedResult.duration,
  }
}

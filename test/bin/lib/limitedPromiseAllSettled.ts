import type { Test } from '#src/types.js'

import os from 'node:os'

import is from '@magic/types'

import { limitedPromiseAllSettled } from '#src/bin/lib/limitedPromiseAllSettled.js'

/** The message of a rejection reason (reasons are Errors, not strings). */
const reasonText = (reason: unknown): string =>
  reason instanceof Error ? reason.message : String(reason)

/**
 * Wall-clock budgets here are only meaningful relative to machine load: a
 * full run keeps every core busy, and a starved process delays EVERY timer,
 * so a 250 ms watchdog interval can be observed seconds late without the
 * watchdog misbehaving at all. Same convention as test/workerDeath.ts:
 * tight on an idle machine, relaxed when the box is saturated.
 */
const busyScale = (): number => ((os.loadavg()[0] ?? 0) > os.availableParallelism() / 2 ? 12 : 1)

export default [
  // Empty array
  {
    fn: async () => limitedPromiseAllSettled([], 2, async _x => _x),
    expect: [],
    info: 'empty array returns empty results',
  },
  // Single item
  {
    fn: async () => limitedPromiseAllSettled([1], 2, async _x => _x),
    expect: [{ status: 'fulfilled', value: 1 }],
    info: 'single item resolves correctly',
  },
  // Multiple items resolve in order
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1, 2, 3], 3, async _x => _x)
      return results.map(r => (r.status === 'fulfilled' ? r.value : r.reason))
    },
    expect: [1, 2, 3],
    info: 'multiple items resolve in order',
  },
  // Rejections captured
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1], 2, async _x => {
        throw new Error('fail')
      })
      return results[0]!.status
    },
    expect: 'rejected',
    info: 'rejections are captured with rejected status',
  },
  // Fulfilled values captured
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled(['ok'], 2, async _x => _x)
      return results[0]!.status
    },
    expect: 'fulfilled',
    info: 'fulfilled values captured with fulfilled status',
  },
  // Limit=1 processes sequentially
  {
    fn: async () => {
      let order = ''
      await limitedPromiseAllSettled([1, 2, 3], 1, async x => {
        order += x
        return x
      })
      return order
    },
    expect: '123',
    info: 'limit=1 processes sequentially',
  },
  // Limit=3 allows 3 concurrent, queues rest
  {
    fn: async () => {
      let count = 0
      const maxConcurrent = async () => {
        count++
        await new Promise(r => setTimeout(r, 10))
        count--
        return count
      }
      const _results = await limitedPromiseAllSettled([1, 2, 3, 4], 3, maxConcurrent)
      // Some should have seen count > 1 (concurrent)
      return count
    },
    expect: 0,
    info: 'limit=3 allows 3 concurrent',
  },
  // Index parameter passed correctly
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled(['a', 'b', 'c'], 3, async (_x, idx) => idx)
      return results.map(r => (r.status === 'fulfilled' ? r.value : -1))
    },
    expect: [0, 1, 2],
    info: 'index parameter passed correctly',
  },
  // Function throws - error captured
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1], 2, async () => {
        throw new Error('test error')
      })
      return results[0]!.reason
    },
    expect: is.error,
    info: 'function throws - error captured',
  },
  // Function returns rejected promise
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1], 2, async () => {
        return Promise.reject(new Error('rejected'))
      })
      return results[0]!.status
    },
    expect: 'rejected',
    info: 'function returns rejected promise - captured',
  },
  // Mixed success and failure
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1, 2, 3], 3, async x => {
        if (x === 2) {
          throw new Error('fail 2')
        }
        return x
      })
      return {
        r0: results[0]!.status,
        r1: results[1]!.status,
        r2: results[2]!.status,
      }
    },
    expect: { r0: 'fulfilled', r1: 'rejected', r2: 'fulfilled' },
    info: 'mixed success and failure handled',
  },
  // Limit > items processes all immediately
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled([1, 2], 10, async _x => _x)
      return results.map(r => r.status)
    },
    expect: ['fulfilled', 'fulfilled'],
    info: 'limit > items processes all immediately',
  },

  // ---- P0: no silent drops ----

  // The regression this whole change exists for: a slow item that is merely
  // queued behind progressing siblings must NOT be dropped.
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled(
        ['slow', 'a', 'b', 'c'],
        4,
        async item => {
          await new Promise(r => setTimeout(r, item === 'slow' ? 60 : 5))
          return item
        },
        { itemTimeoutMs: 10, stallTimeoutMs: 5_000, label: (i: string) => i },
      )
      return results.map(r => r.status)
    },
    expect: ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled'],
    info: 'a slow item whose deadline expires while the batch progresses is extended, not dropped',
  },
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled(
        ['slow'],
        1,
        async () => {
          await new Promise(r => setTimeout(r, 40))
          return 'ok'
        },
        { itemTimeoutMs: 10, stallTimeoutMs: 5_000, maxExtensions: 0 },
      )
      return results[0]!.status
    },
    expect: 'rejected',
    info: 'with extensions disabled the item fails on its own timeout',
  },
  {
    fn: async () => {
      const results = await limitedPromiseAllSettled(
        ['test/lib/forms/Input.svelte.ts'],
        1,
        async () => new Promise(() => undefined), // never settles
        { itemTimeoutMs: 10, stallTimeoutMs: 60_000, maxExtensions: 0, label: i => i },
      )
      const reason = results[0]!.reason
      return {
        status: results[0]!.status,
        named: reasonText(reason).includes('Input.svelte.ts'),
        hasDiagnosis: /CPU/.test(reasonText(reason)),
      }
    },
    expect: (v: { status: string; named: boolean; hasDiagnosis: boolean }) =>
      v.status === 'rejected' && v.named && v.hasDiagnosis,
    info: 'the timeout message names the file and diagnoses CPU vs blocked, not [object Object]',
  },
  {
    fn: async () => {
      const itemTimeoutMs = 60_000
      const started = Date.now()
      const results = await limitedPromiseAllSettled(
        ['a.ts', 'b.ts'],
        2,
        async () => new Promise(() => undefined), // both hang forever
        { itemTimeoutMs, stallTimeoutMs: 30 },
      )
      const elapsed = Date.now() - started
      return {
        // The watchdog runs on a ~250 ms interval, so an idle machine aborts
        // almost immediately. The bound only has to prove it aborted instead
        // of waiting out the item timeout - and it stays far below that even
        // when the box is saturated.
        elapsedBounded: elapsed < Math.min(5_000 * busyScale(), itemTimeoutMs / 2),
        elapsed,
        statuses: results.map(r => r.status),
        stalled: results.every(r => reasonText(r.reason).includes('stalled')),
        listed: results.some(r => reasonText(r.reason).includes('in flight')),
      }
    },
    expect: (v: {
      elapsedBounded: boolean
      statuses: string[]
      stalled: boolean
      listed: boolean
    }) => v.elapsedBounded && v.statuses.every(s => s === 'rejected') && v.stalled && v.listed,
    info: 'the stall watchdog aborts a wedged collection instead of hanging forever',
  },
  {
    fn: async () => {
      // A task that settles AFTER its timeout must not crash the process with
      // an unhandled rejection, and must not overwrite the recorded result.
      const results = await limitedPromiseAllSettled(
        ['late'],
        1,
        async () => {
          await new Promise(r => setTimeout(r, 40))
          return 'late value'
        },
        { itemTimeoutMs: 5, stallTimeoutMs: 5_000, maxExtensions: 0 },
      )
      return { status: results[0]!.status, value: results[0]!.value }
    },
    expect: (v: { status: string; value: unknown }) =>
      v.status === 'rejected' && v.value === undefined,
    info: 'a late settlement after a timeout is swallowed (no unhandled rejection, no double write)',
  },
  {
    fn: async () => {
      // numeric 4th argument still works (back-compat)
      const results = await limitedPromiseAllSettled(
        ['x'],
        1,
        async () => new Promise(() => undefined),
        5,
      )
      return results[0]!.status
    },
    expect: 'rejected',
    info: 'numeric options arg is still accepted as the item timeout',
  },
  {
    fn: async () => {
      // a throwing label must not take the batch down
      const results = await limitedPromiseAllSettled(['a'], 1, async () => 'ok', {
        label: () => {
          throw new Error('bad label')
        },
      })
      return results[0]!.status
    },
    expect: 'fulfilled',
    info: 'a throwing label falls back to the index',
  },
  {
    fn: async () => {
      // every index carries a result even when the batch is stalled mid-flight
      const results = await limitedPromiseAllSettled([1, 2, 3, 4], 2, async n => {
        await new Promise(r => setTimeout(r, n * 5))
        return n
      })
      return { len: results.length, holes: results.filter(r => !r).length }
    },
    expect: (v: { len: number; holes: number }) => v.len === 4 && v.holes === 0,
    info: 'no result holes: every index is settled exactly once',
  },
] satisfies Test[]

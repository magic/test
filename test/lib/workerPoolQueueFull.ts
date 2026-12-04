import type { TestCase } from '#src/types.js'

import { has } from '#lib/has.js'
import { getWorkerPool } from '#lib/workerPool.js'

export default [
  {
    fn: async () => {
      // MAX_QUEUE_SIZE is 1000: with a limit-1 pool, task 0 holds the slot
      // (behind a gate), tasks 1..1000 fill the queue, and task 1001 must
      // be rejected instead of growing the queue unbounded.
      const pool = getWorkerPool(1)
      let releaseGate: () => void = () => undefined
      const gate = new Promise<void>(resolve => {
        releaseGate = resolve
      })
      const tasks: Promise<unknown>[] = []
      for (let i = 0; i < 1002; i++) {
        tasks.push(
          pool(async () => {
            if (i === 0) {
              await gate
            }
            return i
          }),
        )
      }
      let rejected = false
      let message = ''
      try {
        await tasks[1001]
      } catch (e) {
        rejected = true
        message = e instanceof Error ? e.message : String(e)
      }
      // Release the gate and drain the queue so nothing stays pending
      releaseGate()
      const drained = await Promise.all(tasks.slice(0, 1001))
      const firstRan = drained[0] === 0
      return {
        rejected,
        fullMessage: /queue full/.test(message),
        firstRan,
        drainedCount: drained.length,
      }
    },
    expect: has.properties({
      rejected: true,
      fullMessage: true,
      firstRan: true,
      drainedCount: 1001,
    }),
    info: 'pool rejects new tasks once the wait queue hits MAX_QUEUE_SIZE',
  },
] satisfies TestCase[]

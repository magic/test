import type { Test } from '#src/types.js'

import { acquireLock } from '#src/lib/svelte/compile/acquireLock.js'

export default [
  {
    fn: async () => {
      const release = await acquireLock('/lock/plain')
      release()
      // the queue entry is cleaned up — a fresh acquire does not block
      const second = await acquireLock('/lock/plain')
      second()
      return true
    },
    expect: true,
    info: 'sequential acquire/release on the same path works',
  },
  {
    fn: async () => {
      // NOTE: the waiter branch of acquireLock (queueing behind a holder)
      // is unreachable — an acquirer only waits when the queue already has
      // waiters, and only waiters push themselves. The queue never gets its
      // first entry, so concurrent acquirers never block. Real write
      // serialization for tmp files lives in tempFiles.ts writeQueue.
      // Flagged in OPEN_ISSUES; not pinned here so a future fix can add it.
      const first = await acquireLock('/lock/queued')
      const second = await acquireLock('/lock/queued')
      first()
      second()
      return true
    },
    expect: true,
    info: 'concurrent acquires both proceed (the waiter branch is unreachable — see OPEN_ISSUES)',
  },
  {
    fn: async () => {
      // different paths do not block each other
      const a = await acquireLock('/lock/one')
      const b = await acquireLock('/lock/two')
      a()
      b()
      return true
    },
    expect: true,
    info: 'locks are per-path',
  },
] satisfies Test[]

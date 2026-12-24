import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import {
  SHARED_WINDOW_KEY,
  probeDomTimerHealth,
} from '#src/lib/dom/globals.js'
import {
  describePendingImageDecodes,
  getPendingImageDecodes,
} from '#src/lib/dom/image.js'
import { collectTimeoutDiagnostics } from '#src/run/lib/runTestCore.js'

/**
 * Timeout diagnostics (OPEN_ISSUES §8 P4): when a test times out, the runner
 * reports which link of the DOM I/O chain was still in flight — pending
 * native image decodes (napi contention suspect) and the health of happy-dom's
 * window timer scheduler (the FileReader #readFile mechanism — starvation
 * suspect). These tests pin the three probe outcomes and the registry.
 */

const withFakeWindow = async <T>(
  win: unknown,
  fn: () => Promise<T>,
): Promise<T> => {
  const g = globalThis as Record<PropertyKey, unknown>
  const original = g[SHARED_WINDOW_KEY]
  if (win === undefined) {
    delete g[SHARED_WINDOW_KEY]
  } else {
    g[SHARED_WINDOW_KEY] = win
  }
  try {
    return await fn()
  } finally {
    if (original === undefined) {
      delete g[SHARED_WINDOW_KEY]
    } else {
      g[SHARED_WINDOW_KEY] = original
    }
  }
}

export default [
  {
    fn: () =>
      withFakeWindow(
        { setTimeout: (cb: () => void) => setTimeout(cb, 0) },
        () => probeDomTimerHealth(),
      ),
    expect: 'ok',
    info: 'a window whose setTimeout fires reports ok',
  },
  {
    fn: () =>
      withFakeWindow(
        // a scheduler that never fires: the P4 starvation suspect
        { setTimeout: () => undefined },
        () => probeDomTimerHealth(60),
      ),
    expect: 'starved',
    info: 'a window whose setTimeout never fires reports starved after the budget',
  },
  {
    fn: () => withFakeWindow(undefined, () => probeDomTimerHealth()),
    expect: 'no-dom',
    info: 'no shared window → no-dom (the diagnostic stays silent without a DOM)',
  },
  {
    fn: () => {
      // The registry is process-shared: a full-suite run can have decodes
      // in flight from earlier image tests, so assert the registry GREW by
      // one (and the fake entry is the oldest) instead of assuming idle.
      const list = getPendingImageDecodes()
      const beforeCount = list.length
      const before = describePendingImageDecodes()
      list.push({ start: Date.now() - 5000, label: 'data:image/png;base64,TEST' })
      try {
        const after = describePendingImageDecodes()
        return {
          grew: list.length === beforeCount + 1,
          mentionsCount: after.includes(`image decodes pending: ${beforeCount + 1}`),
          mentionsOldest: after.includes('oldest 500'),
          idleDescribesEmpty: beforeCount === 0 ? before === '' : true,
        }
      } finally {
        list.splice(
          list.findIndex(d => d.label === 'data:image/png;base64,TEST'),
          1,
        )
      }
    },
    expect: has.properties({
      grew: true,
      mentionsCount: true,
      mentionsOldest: true,
      idleDescribesEmpty: true,
    }),
    info: 'the pending-decode registry describes in-flight native decodes (count + oldest elapsed) and survives pre-existing entries from other tests',
  },
  {
    fn: () => collectTimeoutDiagnostics(new Error('some assertion blew up')),
    expect: '',
    info: 'non-timeout errors produce no diagnostics',
  },
  {
    fn: () =>
      withFakeWindow(
        { setTimeout: () => undefined },
        async () => {
          const list = getPendingImageDecodes()
          const beforeCount = list.length
          list.push({ start: Date.now() - 30000, label: 'data:image/png;base64,TEST' })
          try {
            const diagnostics = await collectTimeoutDiagnostics(
              new Error('Test timed out after 30000ms: /lib/dom/image.ts.isImageTransparent'),
            )
            return {
              mentionsDecodes: diagnostics.includes(
                `image decodes pending: ${beforeCount + 1}`,
              ),
              mentionsStarved: diagnostics.includes('dom timer probe: starved'),
            }
          } finally {
            list.splice(list.findIndex(d => d.label === 'data:image/png;base64,TEST'), 1)
          }
        },
      ),
    expect: has.properties({
      mentionsDecodes: true,
      mentionsStarved: true,
    }),
    info: 'a timed-out test with a pending decode AND a starved timer system reports both — the P4 discriminating data',
  },
] satisfies Test[]
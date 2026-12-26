import type { Test } from '#src/types.js'

import { freezeRaf, unfreezeRaf } from '#lib/dom/globals.js'

export default [
  {
    // __isolate: freezing rAF is process-global. Array-form + __isolate
    // routes this test to an isolated worker batch (executeBatchInWorker),
    // where the freeze window cannot break sibling suites that await a frame
    // (object-form suites only get main-thread snapshot/restore, which runs
    // parallel to siblings and raced test/lib/dom/globals/requestAnimationFrame.ts).
    __isolate: true,
    // single sequential fn: freezing is process-global, so every scenario
    // (frozen behavior, idempotency, restore) must not interleave
    fn: async () => {
      const origRaf = globalThis.requestAnimationFrame
      const origWinRaf = window.requestAnimationFrame
      const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
      let called = false
      // closure read: keeps TS from narrowing `called` to false after the
      // frozen-phase check (the frame callback flips it later)
      const wasCalled = (): boolean => called

      try {
        // --- frozen: callbacks never fire, rAF resolves to 0
        freezeRaf()
        globalThis.requestAnimationFrame(() => {
          called = true
        })
        const id = globalThis.requestAnimationFrame(() => {})
        window.requestAnimationFrame(() => {
          called = true
        })
        await wait(32)
        const frozen = [called === false, id === 0, window.requestAnimationFrame !== origWinRaf]

        // --- idempotent: a second freeze must not clobber the originals
        freezeRaf()

        // --- unfreeze: originals restored, frames fire again
        unfreezeRaf()
        const restored = [globalThis.requestAnimationFrame === origRaf]
        globalThis.requestAnimationFrame(() => {
          called = true
        })
        await wait(32)
        restored.push(wasCalled() === true, window.requestAnimationFrame === origWinRaf)

        // --- unfreeze without freeze is a no-op
        const beforeNoop = globalThis.requestAnimationFrame
        unfreezeRaf()
        restored.push(globalThis.requestAnimationFrame === beforeNoop)

        return [...frozen, ...restored]
      } finally {
        unfreezeRaf()
      }
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'freezeRaf stops frame callbacks (globalThis + window), is idempotent; unfreezeRaf restores a working rAF',
  },
] satisfies Test[]

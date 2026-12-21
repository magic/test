import is from '@magic/types'

import { initGlobals } from '#lib/dom/globals.js'

/**
 * P3 acceptance (.plans/COMPONENTS.md): the DOM build must run BEFORE the
 * first test module is imported. File/Blob/FormData/... are Node-owned keys
 * that cannot carry lazy getters, so with the lazy default a `new File(...)`
 * constructed before the first DOM access produced a File from a DIFFERENT
 * realm than happy-dom's FileReader expects — a deterministic
 * "parameter 1 is not of type 'Blob'" failure in single-file runs.
 *
 * The runner arms eagerly (armDomLazy builds the window at worker/import
 * start), so by the time this file runs the brands must already agree.
 */
export default {
  beforeAll: initGlobals,
  tests: [
    {
      fn: () => globalThis.File === globalThis.window.File,
      expect: true,
      info: 'globalThis.File is the happy-dom class (eager build ran before test code)',
    },
    {
      fn: () => globalThis.Blob === globalThis.window.Blob,
      expect: true,
      info: 'globalThis.Blob is the happy-dom class',
    },
    {
      fn: () => new File(['x'], 'x.txt') instanceof globalThis.window.Blob,
      expect: true,
      info: 'new File() passes the happy-dom Blob brand check',
    },
    {
      fn: async () => {
        const file = new File(['hello'], 'hello.txt', { type: 'text/plain' })
        const reader = new globalThis.window.FileReader()
        const result = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(file)
        })
        return result
      },
      expect: (v: unknown) => is.string(v) && (v as string).startsWith('data:text/plain'),
      info: 'FileReader.readAsDataURL accepts a File built before any DOM access (no brand race)',
    },
    {
      fn: async () => {
        // The mirror case: a Blob part inside a File, read through the same
        // reader — the mixed-state partial brands the plan describes.
        const blob = new Blob(['part'], { type: 'text/plain' })
        const file = new File([blob], 'mixed.txt')
        const reader = new globalThis.window.FileReader()
        const result = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(file)
        })
        return is.string(result)
      },
      expect: true,
      info: 'File with Blob parts reads back consistently in one function',
    },
  ],
}

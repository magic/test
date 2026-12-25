import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { initMaplibre } from '#lib/dom/maplibre.js'

/**
 * initMaplibre is the one-call setup (fake WebGL2 + Worker shim) that a real
 * maplibre-gl Map needs on top of the DOM test environment. The suite is a
 * SINGLE test on purpose: initMaplibre mutates globalThis.Worker and the
 * canvas prototype patch, and initWorkerShim is a no-op while a Worker global
 * exists — so the check removes the global first, installs, asserts, and
 * restores. Parallel cases would race the very global they inspect.
 */

// A trivial worker bundle (same shape as the workerShim suite's echo bundle):
// the shim only needs a resolvable path at install time.
const ECHO_BUNDLE = `
self.onmessage = (ev) => {
  self.postMessage({ echo: ev.data })
}
`

const writeBundle = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-maplibre-'))
  const file = path.join(dir, 'bundle.mjs')
  fs.writeFileSync(file, ECHO_BUNDLE)
  return file
}

export default [
  {
    fn: async () => {
      const g = globalThis as { Worker?: unknown }
      const had = 'Worker' in g
      const prev = g.Worker
      const bundle = writeBundle()
      // initWorkerShim bails while a Worker global exists — start from none
      delete g.Worker
      try {
        initMaplibre({ workerBundle: bundle })
        const workerInstalled = typeof g.Worker === 'function'
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl2')
        const gl2 = canvas.getContext('webgl2')
        return {
          workerInstalled,
          gl: gl !== null,
          shared: gl === gl2,
        }
      } finally {
        if (had) {
          g.Worker = prev
        } else {
          delete g.Worker
        }
        fs.rmSync(path.dirname(bundle), { recursive: true, force: true })
      }
    },
    expect: (v: { workerInstalled: boolean; gl: boolean; shared: boolean }) =>
      v.workerInstalled === true && v.gl === true && v.shared === true,
    info: 'initMaplibre installs the Worker shim and the fake WebGL2 context in one call',
  },
] satisfies Test[]

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { acquireLock } from '#lib/svelte/compile/acquireLock.js'
import { computeTempPath, writeTempFile } from '#lib/svelte/compile/tempFiles.js'
import { CACHE_DIR, getCwd } from '#src/constants.js'

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

let base: string

export default {
  beforeAll: async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-temp-'))
  },
  afterAll: async () => {
    fs.rmSync(base, { recursive: true, force: true })
  },
  tests: [
    {
      fn: async () => {
        // acquireLock resolves a release function; releasing (even twice) is safe
        const release = await acquireLock(`${base}/lock-a`)
        if (typeof release !== 'function') {
          throw new Error('acquireLock did not return a release function')
        }
        release()
        release()
        // the path is usable again after release
        const release2 = await acquireLock(`${base}/lock-a`)
        release2()
        return true
      },
      info: 'acquireLock returns an idempotent release function',
    },
    {
      fn: async () => {
        // Concurrent acquirers for the same path must not deadlock: the gate
        // serializes only while waiters are queued, so all must resolve.
        const results = await Promise.all(
          [1, 2, 3].map(() =>
            acquireLock(`${base}/lock-b`).then(release => {
              release()
              return true
            }),
          ),
        )
        if (!results.every(Boolean)) {
          throw new Error('concurrent acquireLock calls did not all resolve')
        }
        await sleep(10)
        return true
      },
      info: 'acquireLock never deadlocks concurrent acquirers',
    },
    {
      fn: async () => {
        // Different paths are independent: no blocking
        const releaseA = await acquireLock(`${base}/lock-c`)
        const start = Date.now()
        const releaseB = await acquireLock(`${base}/lock-d`)
        const elapsed = Date.now() - start
        releaseA()
        releaseB()
        if (elapsed > 100) {
          throw new Error(`unrelated locks blocked each other (${elapsed}ms)`)
        }
        return true
      },
      info: 'acquireLock does not block across different paths',
    },
    {
      fn: () => {
        const inside = path.join(getCwd(), 'src', 'lib', 'svelte', 'x.svelte')
        const temp = computeTempPath(inside)
        if (!temp.startsWith(path.join(getCwd(), CACHE_DIR))) {
          throw new Error(`temp path not anchored to CACHE_DIR: ${temp}`)
        }
        if (!temp.endsWith('.mjs')) {
          throw new Error(`temp path missing .mjs suffix: ${temp}`)
        }
        return true
      },
      info: 'computeTempPath anchors project files under CACHE_DIR with .mjs',
    },
    {
      fn: () => {
        const nmPath = '/proj/node_modules/pkg/lib/thing.svelte'
        const temp = computeTempPath(nmPath)
        if (!temp.includes('node_modules_processed')) {
          throw new Error(`node_modules path not mirrored: ${temp}`)
        }
        if (!temp.endsWith(path.join('pkg', 'lib', 'thing.svelte'))) {
          throw new Error(`unexpected node_modules mirror path: ${temp}`)
        }
        return true
      },
      info: 'computeTempPath mirrors node_modules files into node_modules_processed',
    },
    {
      fn: () => {
        const outsidePath = path.join(os.tmpdir(), 'outside-project.svelte')
        const temp = computeTempPath(outsidePath)
        if (!temp.includes('outside')) {
          throw new Error(`outside file not anchored: ${temp}`)
        }
        return true
      },
      info: 'computeTempPath anchors files outside the project via outside/ prefix',
    },
    {
      fn: async () => {
        const source = path.join(base, 'dup.svelte')
        fs.writeFileSync(source, '<h1>dup</h1>')
        // Concurrent writes for the same source dedup to a single write
        const [a, b] = await Promise.all([
          writeTempFile(source, 'DUPLICATE-CODE'),
          writeTempFile(source, 'DUPLICATE-CODE'),
        ])
        if (a !== b) {
          throw new Error(`concurrent writeTempFile returned different paths: ${a} vs ${b}`)
        }
        const content = await fs.promises.readFile(a, 'utf-8')
        if (content !== 'DUPLICATE-CODE') {
          throw new Error(`wrong temp file content: ${content}`)
        }
        return true
      },
      info: 'writeTempFile dedups concurrent writes for the same source',
    },
  ],
}

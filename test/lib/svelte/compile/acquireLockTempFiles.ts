import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { has } from '#lib/has.js'
import { acquireLock } from '#lib/svelte/compile/acquireLock.js'
import { computeTempPath, writeTempFile } from '#lib/svelte/compile/tempFiles.js'
import { CACHE_DIR, getCwd } from '#src/constants.js'
import { is } from '#src/index.js'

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
        release()
        release()
        // the path is usable again after release
        const release2 = await acquireLock(`${base}/lock-a`)
        release2()
        return { release, release2 }
      },
      expect: has.properties({ release: is.fn, release2: is.fn }),
      info: 'acquireLock returns an idempotent release function and the path is re-acquirable after release',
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
        await sleep(10)
        return results
      },
      expect: [is.arr, is.len.eq(3), has.at(0, true), has.at(1, true), has.at(2, true)],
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
        return elapsed
      },
      expect: (ms: number) => is.number(ms) && is.lte(ms, 100),
      info: 'acquireLock does not block across different paths',
    },
    {
      fn: () => computeTempPath(path.join(getCwd(), 'src', 'lib', 'svelte', 'x.svelte')),
      expect: [has.start(path.join(getCwd(), CACHE_DIR)), has.end('.mjs')],
      info: 'computeTempPath anchors project files under CACHE_DIR with .mjs',
    },
    {
      fn: () => computeTempPath('/proj/node_modules/pkg/lib/thing.svelte'),
      expect: [
        has.string('node_modules_processed'),
        has.end(path.join('pkg', 'lib', 'thing.svelte')),
      ],
      info: 'computeTempPath mirrors node_modules files into node_modules_processed',
    },
    {
      fn: () => computeTempPath(path.join(os.tmpdir(), 'outside-project.svelte')),
      expect: has.string('outside'),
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
        return { a, b, content: await fs.promises.readFile(a, 'utf-8') }
      },
      expect: [
        has.properties({ content: 'DUPLICATE-CODE' }),
        (v: { a: string; b: string }) => v.a === v.b,
      ],
      info: 'writeTempFile dedups concurrent writes for the same source',
    },
  ] satisfies TestCase[],
}

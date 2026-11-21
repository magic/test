import { mkdir, readFile, rm, access } from 'node:fs/promises'
import path from 'node:path'

import { WriteQueue } from '#lib/svelte/compile/writeQueue.js'
import { CACHE_DIR } from '#src/constants.js'

// flushPath contract: after it returns, the file MUST be on disk — callers
// immediately write the .map sidecar next to it and hand the file's URL to
// the ESM loader. A batch flush() triggered by a DIFFERENT file's write()
// consumes the pending entry and writes it in the background; flushPath used
// to no-op when the entry was already consumed, letting the sidecar write
// (no mkdir of its own) race the batch's still-in-flight mkdir — transient
// ENOENTs on cold caches that dropped whole test files.
//
// Fixtures live under the cache dir (anchored, self-contained); every test
// uses its own subdirectory so parallel tests never collide.

const BASE = path.join(process.cwd(), CACHE_DIR, 'writeQueue')
const fileExists = (f: string) =>
  access(f).then(
    () => true,
    () => false,
  )

export default {
  beforeAll: async () => {
    await mkdir(BASE, { recursive: true })
  },
  afterAll: async () => {
    await rm(BASE, { recursive: true, force: true }).catch(() => undefined)
  },
  tests: [
    {
      fn: async () => {
        // batchSize far away, interval huge → only an explicit flush() batches
        const q = new WriteQueue(10, 60_000)
        const dir = path.join(BASE, 'batch-consumed')
        await mkdir(dir, { recursive: true })
        const a = path.join(dir, 'a.js')
        const b = path.join(dir, 'b.js')
        await q.write(a, 'A')
        await q.write(b, 'B')
        // Start a batch flush WITHOUT awaiting: it snapshots + clears the
        // pending entries synchronously, then writes them in the background.
        const flushP = q.flush()
        // The entry is consumed but the write is still in flight. flushPath
        // must wait for the batch instead of returning a missing file.
        await q.flushPath(a)
        const existsImmediately = await fileExists(a)
        const content = existsImmediately ? await readFile(a, 'utf-8') : 'MISSING'
        await flushP
        const bAlsoLanded = await fileExists(b)
        return { existsImmediately, content, bAlsoLanded }
      },
      expect: (v: { existsImmediately: boolean; content: string; bAlsoLanded: boolean }) =>
        v.existsImmediately && v.content === 'A' && v.bAlsoLanded,
      info: 'flushPath after batch consumption: file guaranteed on disk before returning',
    },
    {
      fn: async () => {
        const q = new WriteQueue(10, 60_000)
        const dir = path.join(BASE, 'pending')
        await mkdir(dir, { recursive: true })
        const f = path.join(dir, 'c.js')
        await q.write(f, 'C')
        await q.flushPath(f)
        return {
          exists: await fileExists(f),
          content: await readFile(f, 'utf-8'),
          pending: q.pendingCount,
        }
      },
      expect: (v: { exists: boolean; content: string; pending: number }) =>
        v.exists && v.content === 'C' && v.pending === 0,
      info: 'flushPath with a pending entry: writes the file eagerly',
    },
    {
      fn: async () => {
        const q = new WriteQueue(10, 60_000)
        const dir = path.join(BASE, 'already-flushed')
        await mkdir(dir, { recursive: true })
        const f = path.join(dir, 'd.js')
        await q.write(f, 'D')
        await q.flush()
        // No in-flight flush, entry already written — must be a safe no-op
        // that leaves the file untouched.
        await q.flushPath(f)
        return {
          exists: await fileExists(f),
          content: await readFile(f, 'utf-8'),
        }
      },
      expect: (v: { exists: boolean; content: string }) => v.exists && v.content === 'D',
      info: 'flushPath after a completed flush: no-op, file intact',
    },
  ],
}

import type { Test } from '#src/types.js'

import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'

import { mutateManifest, type ManifestMutation } from '#lib/caches/persistentCache.js'
import { CACHE_DIR } from '#src/constants.js'

// Read the manifest STRAIGHT FROM DISK, bypassing loadManifest's in-memory
// cache: mutations are applied by the dedicated writer worker (another thread),
// and the cache could mask a just-written entry. The guard is about what is
// actually ON DISK, not about cache visibility.
const readManifestFromDisk = async (): Promise<{
  sources: Record<string, unknown>
} | null> => {
  try {
    const raw = await readFile(path.join(process.cwd(), CACHE_DIR, 'manifest.json'), 'utf-8')
    return JSON.parse(raw) as { sources: Record<string, unknown> }
  } catch {
    return null
  }
}

/**
 * Guard tests for the dedicated manifest writer (see persistentCache.ts).
 *
 * The writer routes every manifest mutation through one worker thread so a
 * starved caller can never hold the file lock for seconds. The invariant that
 * must NOT regress is the one the file lock exists for: concurrent mutations
 * never lose each other's entries. These tests hammer the new mutation API
 * concurrently and assert the final manifest is exactly right.
 *
 * Fixtures live under a run-unique namespace in the shared manifest and are
 * removed in afterAll, so the run leaves no trace.
 */

const RUN = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const NS = `__manifestWriterGuard-${RUN}`
const guardPath = (name: string) => `${CACHE_DIR}/${NS}/${name}.svelte`

const entryFor = (i: number) => ({ mtime: 1_000_000 + i, size: 100 + i, hash: `guardhash${i}` })

// Every path this run created, so afterAll can drop exactly our entries.
const created: string[] = []

const setMany = async (names: string[]): Promise<ManifestMutation[]> => {
  const mutations: ManifestMutation[] = []
  for (let i = 0; i < names.length; i++) {
    const p = guardPath(names[i] as string)
    created.push(p)
    mutations.push({ kind: 'set-source', path: p, entry: entryFor(i) })
  }
  return mutations
}

const presentCount = async (paths: string[]): Promise<number> => {
  const m = await readManifestFromDisk()
  if (!m) {
    return 0
  }
  return paths.filter(p => m.sources[p] !== undefined).length
}

export default {
  afterAll: async () => {
    // Drop every entry this run recorded so the shared manifest stays clean.
    if (created.length > 0) {
      await mutateManifest({ kind: 'drop-sources', paths: created }).catch(() => undefined)
    }
    await rm(`${CACHE_DIR}/${NS}`, { recursive: true, force: true }).catch(() => undefined)
  },
  tests: [
    {
      fn: async () => {
        // 60 set-source mutations fired concurrently — the worker must apply
        // every one. A lost update here is exactly the phantom-miss bug the
        // manifest lock (and now the serialized writer) exists to prevent.
        const mutations = await setMany(Array.from({ length: 60 }, (_, i) => `set${i}`))
        await Promise.all(mutations.map(m => mutateManifest(m)))
        const paths = mutations.map(m => (m as { path: string }).path)
        return { expected: 60, present: await presentCount(paths) }
      },
      expect: (v: { expected: number; present: number }) => v.present === v.expected,
      info: 'concurrent set-source mutations are all recorded (no lost updates)',
    },
    {
      fn: async () => {
        // drop-sources must report exactly how many entries it removed, and
        // leave absent paths untouched.
        const set = await setMany(Array.from({ length: 10 }, (_, i) => `drop${i}`))
        await Promise.all(set.map(m => mutateManifest(m)))
        const presentPaths = set.map(m => (m as { path: string }).path)
        const absentPaths = [0, 1, 2, 3, 4].map(i => guardPath(`never-existed-${i}`))
        const res = await mutateManifest({
          kind: 'drop-sources',
          paths: [...presentPaths, ...absentPaths],
        })
        return {
          deleted: res.deleted,
          written: res.written,
          stillPresent: await presentCount(presentPaths),
        }
      },
      expect: (v: { deleted: number; written: boolean; stillPresent: number }) =>
        v.deleted === 10 && v.written === true && v.stillPresent === 0,
      info: 'drop-sources reports the true removed count and clears the entries',
    },
    {
      fn: async () => {
        // Interleave sets and drops concurrently; the final state must be
        // self-consistent (every still-set path present, every dropped path
        // gone) with no corruption from concurrent read-modify-writes.
        const a = await setMany(Array.from({ length: 20 }, (_, i) => `mix-a${i}`))
        const b = await setMany(Array.from({ length: 20 }, (_, i) => `mix-b${i}`))
        await Promise.all([
          ...a.map(m => mutateManifest(m)),
          ...b.slice(0, 10).map(m => mutateManifest(m)),
        ])
        // Drop half of `a` while `b` is still being written.
        const aPaths = a.map(m => (m as { path: string }).path)
        await mutateManifest({ kind: 'drop-sources', paths: aPaths.slice(0, 10) })
        await Promise.all(b.slice(10).map(m => mutateManifest(m)))
        const keptA = await presentCount(aPaths.slice(10))
        const droppedA = await presentCount(aPaths.slice(0, 10))
        const keptB = await presentCount(b.map(m => (m as { path: string }).path))
        return { keptA, droppedA, keptB }
      },
      expect: (v: { keptA: number; droppedA: number; keptB: number }) =>
        v.keptA === 10 && v.droppedA === 0 && v.keptB === 20,
      info: 'interleaved concurrent set/drop mutations converge to a consistent manifest',
    },
  ] satisfies Test[],
}

import crypto from 'node:crypto'
import path from 'node:path'

import fs from '@magic/fs'

import {
  getCachedCompile,
  readSource,
  recordCompile,
  getCacheRelPath,
  getCacheDir,
  dropManifestEntries,
  sweepStaleManifest,
  loadManifest,
} from '#lib/caches/persistentCache.js'
import { compileSvelte } from '#lib/svelte/compile/compileSvelte.js'
import { CACHE_DIR } from '#src/constants.js'

// Manifest-level semantics of the persistent compile cache. Fixture sources
// live under the cache dir so they anchor to normal (non-outside) paths;
// each test uses its own subdirectory so parallel tests never collide.

// The run token makes fixtures unique PER RUN, not just per test. The cache
// dir is shared by every concurrent `t` process (two overlapping runs, a
// watcher, CI matrix jobs), and these tests delete + re-read their fixtures:
// with a shared BASE, run A's afterAll `rm -rf` removed the very file run B's
// test had just recorded, so getCachedCompile saw a missing source and
// returned a phantom miss ({ a: null, same: true }) — or recordCompile threw
// ENOENT on a fixture that had just vanished.
const RUN = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const BASE = path.join(process.cwd(), CACHE_DIR, 'persistentCacheManifest', RUN)
const SRC = (name: string) => path.join(BASE, name, 'Fixture.svelte')

// Every fixture this run created (source + its compiled artifact), so
// afterAll can clean up exactly what it owns.
const created: string[] = []

const mk = async (name: string, content: string) => {
  const file = SRC(name)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, content)
  created.push(file)
  return file
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const sha256 = (content: string) => crypto.createHash('sha256').update(content).digest('hex')

/** The version identity of a fixture as it stands — what a compile would read. */
const versionOf = async (file: string) => (await readSource(file)).version

export default {
  beforeAll: async () => {
    await fs.mkdir(BASE, { recursive: true })
  },
  afterAll: async () => {
    await fs.rm(BASE, { recursive: true, force: true }).catch(() => undefined)
    // Compiled artifacts mirror the source path UNDER the cache dir, so they
    // live outside BASE (cache/<rel>/...) and are not covered by the rm above.
    await Promise.all(
      created.map(file =>
        fs
          .rm(path.join(process.cwd(), CACHE_DIR, getCacheRelPath(file)), { force: true })
          .catch(() => undefined),
      ),
    )
    // No sweepStaleManifest() here: it is global and would drop entries a
    // concurrent run just recorded. The next run sweeps at startup.
  },
  tests: [
    {
      fn: async () => {
        const file = await mk('hit', '<div>one</div>')
        const js = 'const x = 1\n//# sourceMappingURL=Fixture.svelte.js.map\n'
        await recordCompile(file, js, await versionOf(file))
        const hit = await getCachedCompile(file)
        return { js: hit?.js ?? null }
      },
      expect: (v: { js: string | null }) =>
        v.js === 'const x = 1\n//# sourceMappingURL=Fixture.svelte.js.map\n',
      info: 'recordCompile then getCachedCompile returns the recorded js',
    },
    {
      fn: async () => {
        const file = await mk('changed', '<div>a</div>')
        await recordCompile(file, 'jsA', await versionOf(file))
        await sleep(25)
        await fs.writeFile(file, '<div>different content, different size</div>')
        const after = await getCachedCompile(file)
        return after === null
      },
      expect: true,
      info: 'changed source (mtime+size mismatch → hash) invalidates the entry',
    },
    {
      fn: async () => {
        const file = await mk('deleted', '<div>d</div>')
        await recordCompile(file, 'jsD', await versionOf(file))
        await fs.rm(file)
        const after = await getCachedCompile(file)
        // The stale drop is fire-and-forget (must not block the read path);
        // poll briefly for it to land.
        let entryDropped = false
        for (let i = 0; i < 100 && !entryDropped; i++) {
          const m = await loadManifest()
          entryDropped = !m?.sources[file]
          if (!entryDropped) {
            await new Promise(resolve => setTimeout(resolve, 25))
          }
        }
        return { miss: after === null, entryDropped }
      },
      expect: (v: { miss: boolean; entryDropped: boolean }) => v.miss && v.entryDropped,
      info: 'deleted source: stale entry is dropped lazily',
    },
    {
      fn: () => {
        const rel = getCacheRelPath('/tmp/some-outside-dir/Comp.svelte')
        return { rel, anchored: rel.startsWith('outside/tmp/some-outside-dir') }
      },
      expect: (v: { rel: string; anchored: boolean }) => v.anchored && !v.rel.startsWith('..'),
      info: 'outside-root sources anchor under outside/ (cannot escape the cache dir)',
    },
    {
      fn: async () => {
        const file = await mk('sweep', '<div>s</div>')
        await recordCompile(file, 'jsS', await versionOf(file))
        await fs.rm(file)
        const dropped = await sweepStaleManifest()
        // The sweep runs over the WHOLE shared manifest, so a concurrent run
        // can drop this entry first — our own count is then 0 while the
        // behaviour under test still holds. Assert the outcome, keep the
        // count in the result for the failure printout.
        const m = await loadManifest()
        return { dropped, entryGone: !m?.sources[file] }
      },
      expect: (v: { dropped: number; entryGone: boolean }) => v.entryGone,
      info: 'sweepStaleManifest drops entries whose source is gone',
    },
    {
      fn: async () => {
        const file = await mk('fastpath', '<div>fp</div>')
        await recordCompile(file, 'jsFP', await versionOf(file))
        const hit1 = await getCachedCompile(file)
        // two consecutive reads must both hit (stat fast path, no rewrite)
        const hit2 = await getCachedCompile(file)
        return { a: hit1?.js ?? null, same: hit1?.js === hit2?.js }
      },
      expect: (v: { a: string | null; same: boolean }) => v.a === 'jsFP' && v.same,
      info: 'consecutive getCachedCompile calls both hit (stat fast path)',
    },
    {
      /*
       * The stale-artifact race, end to end through the real compile:
       * `compileSvelte` reads the source, and everything after that
       * (processImports over the dependency tree, the transform, the writes) is
       * a window in which the file can be rewritten — 25ms-800ms measured on a
       * real project. Recording the version the compile read keeps the entry
       * describing the version the artifact was built from, so the next lookup
       * misses. Recording a stat taken *now* (the old shape) pairs the new
       * file's identity with the old output and validates forever.
       */
      fn: async () => {
        const file = await mk('race', '<script>let { a = 1 } = $props()</script>\n<p>{a}</p>\n')
        const compiled = await compileSvelte(file)
        const compiledVersion = compiled.sourceVersion

        // the rewrite lands inside the compile window
        await fs.writeFile(file, '<script>let { a = 2222222 } = $props()</script>\n<p>{a}</p>\n')

        await recordCompile(file, compiled.js, compiledVersion!)

        const m = await loadManifest()
        const entry = m?.sources[file]

        return {
          miss: (await getCachedCompile(file)) === null,
          entryIsTheCompiledVersion:
            entry?.hash === compiledVersion?.hash && entry?.size === compiledVersion?.size,
        }
      },
      expect: (v: { miss: boolean; entryIsTheCompiledVersion: boolean }) =>
        v.miss && v.entryIsTheCompiledVersion,
      info: 'a rewrite during the compile leaves the entry on the compiled version (miss, never a stale hit)',
    },
    {
      fn: async () => {
        const content = '<div>read me</div>'
        const file = await mk('readSource', content)
        const { source, version } = await readSource(file)
        const stat = await fs.stat(file)

        return {
          sourceIsTheFile: source === content,
          hashIsTheContent: version.hash === sha256(content),
          sizeIsTheFile: version.size === stat.size,
          mtimeIsTheFile: version.mtime === stat.mtimeMs,
        }
      },
      expect: (v: Record<string, boolean>) => Object.values(v).every(Boolean),
      info: 'readSource returns the bytes and the version identity they came from',
    },
    {
      fn: async () => {
        const file = await mk('versionOf', '<div>v1</div>')
        const v1 = await versionOf(file)

        await sleep(25)
        await fs.writeFile(file, '<div>v2 - longer and different</div>')
        const v2 = await versionOf(file)

        return { differs: v1.hash !== v2.hash && v1.size !== v2.size && v1.mtime !== v2.mtime }
      },
      expect: (v: { differs: boolean }) => v.differs,
      info: 'a rewritten source gets a different version identity (hash, size and mtime)',
    },
    {
      /*
       * The residual hole in the old validation: getCachedCompile used to skip
       * the hash whenever mtime AND size matched, and an mtime-preserving
       * rewrite reproduces both (`cp -p`, `rsync -a`, `touch -r`, a backup
       * restore) — same length, same mtime, different bytes. That was a hit
       * serving the previous version's artifact.
       *
       * The mtime is pinned to a whole-millisecond timestamp first so the
       * restore below is bit-exact: a Date round-trips through utimes to the
       * same nanoseconds, and the entry then really does match the file on the
       * pair the fast path trusted.
       */
      fn: async () => {
        const file = await mk('utimes', '<div>one</div>')
        const pinned = new Date(1700000000000)

        await fs.utimes(file, pinned, pinned)
        await recordCompile(file, 'jsOne', await versionOf(file))

        // First lookup: the entry is valid, and this populates the hash memo.
        const hit = await getCachedCompile(file)

        const before = await fs.stat(file)

        // same byte length, then the same mtime
        await fs.writeFile(file, '<div>two</div>')
        await fs.utimes(file, pinned, pinned)

        const stat = await fs.stat(file)
        const after = await getCachedCompile(file)

        return {
          hitBefore: hit !== null,
          sameSize: stat.size === before.size,
          sameMtime: stat.mtimeMs === before.mtimeMs,
          miss: after === null,
        }
      },
      expect: (v: { hitBefore: boolean; sameSize: boolean; sameMtime: boolean; miss: boolean }) =>
        v.hitBefore && v.sameSize && v.sameMtime && v.miss,
      info: 'a rewrite that reproduces mtime and size still misses (the hash is never skipped, and the memo is not fooled)',
    },
    {
      fn: () => getCacheDir() === CACHE_DIR,
      expect: true,
      info: 'getCacheDir returns the module-level CACHE_DIR',
    },
    {
      fn: () => dropManifestEntries([]),
      expect: 0,
      info: 'dropManifestEntries with no keys is a no-op (never touches the manifest)',
    },
    {
      fn: async () => {
        const file = await mk('dropped', '<div>drop me</div>')
        await recordCompile(file, 'jsDrop', await versionOf(file))
        const hitBefore = (await getCachedCompile(file)) !== null
        const dropped = await dropManifestEntries([file])
        const hitAfter = await getCachedCompile(file)
        const m = await loadManifest()
        return {
          hitBefore,
          dropped,
          missAfter: hitAfter === null,
          entryGone: m ? !m.sources[file] : false,
        }
      },
      expect: (v: {
        hitBefore: boolean
        dropped: number
        missAfter: boolean
        entryGone: boolean
      }) => v.hitBefore && v.dropped >= 1 && v.missAfter && v.entryGone,
      info: 'dropManifestEntries removes the recorded entry (the cache-cap eviction path)',
    },
    {
      fn: async () => {
        // an unknown key: nothing to drop, but the mutation still runs
        const unknown = path.join(BASE, 'never-recorded', 'Ghost.svelte')
        const dropped = await dropManifestEntries([unknown])
        return dropped
      },
      expect: (v: number) => v === 0,
      info: 'dropping a key that was never recorded drops nothing',
    },
  ],
}

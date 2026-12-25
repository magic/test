import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { getPipelineStamp, isStaleManifest, loadManifest } from '#lib/caches/persistentCache.js'
import { compileSvelteWithWrite } from '#lib/svelte/compile/compileSvelteWithWrite.js'

// Fixtures live in os.tmpdir like the other compile suites: sources outside the
// project anchor under <cache>/outside/, which keeps them out of the tree.
let base: string

const fixture = (name: string) => path.join(base, name)

/** Pin an mtime to a whole millisecond so it round-trips exactly through utimes. */
const pinned = new Date(1700000000000)

export default {
  beforeAll: () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-test-island-'))
  },
  afterAll: () => {
    fs.rmSync(base, { recursive: true, force: true })
  },
  tests: [
    {
      /*
       * The .map is part of the island. It used to be unchecked, so a missing
       * sidecar (partial wipe, failed write) left the component hitting the
       * cache with every import intact and every test green — while V8 coverage
       * silently reported 0% for it. Requiring the sidecar turns that into the
       * existing recompile-and-heal path.
       */
      fn: async () => {
        const source = fixture('Map.svelte')
        fs.writeFileSync(source, '<h1>one</h1>')

        const first = await compileSvelteWithWrite(source)
        const wroteMap = fs.existsSync(`${first.tmpFile}.map`)

        fs.rmSync(`${first.tmpFile}.map`, { force: true })

        const second = await compileSvelteWithWrite(source)

        return {
          referencedMap: first.js.includes('sourceMappingURL='),
          wroteMap,
          healed: fs.existsSync(`${second.tmpFile}.map`),
          sameArtifact: first.js === second.js,
        }
      },
      expect: (v: {
        referencedMap: boolean
        wroteMap: boolean
        healed: boolean
        sameArtifact: boolean
      }) => v.referencedMap && v.wroteMap && v.healed && v.sameArtifact,
      info: 'a missing .map sidecar is detected on the next hit and recompiled (coverage heals)',
    },
    {
      /*
       * The hit memo short-circuits getCachedCompile, so it is the one path a
       * stale hit could take past the source hash. The same byte length with a
       * restored mtime (`cp -p`, `rsync -a`, `touch -r`) reproduces the pair the
       * memo used to trust; the content change has to survive anyway.
       */
      fn: async () => {
        const source = fixture('Memo.svelte')
        fs.writeFileSync(source, '<h1>one</h1>')

        fs.utimesSync(source, pinned, pinned)

        // First compile records the artifact; the second is a cache hit, which
        // is what populates the memo the rewrite then has to defeat.
        await compileSvelteWithWrite(source)
        await compileSvelteWithWrite(source)

        // same length, same mtime, different bytes
        fs.writeFileSync(source, '<h1>two</h1>')
        fs.utimesSync(source, pinned, pinned)

        const after = await compileSvelteWithWrite(source)
        const stat = fs.statSync(source)

        return {
          sameLength: stat.size === '<h1>one</h1>'.length,
          sameMtime: stat.mtimeMs === pinned.getTime(),
          rendered: after.js.includes('two'),
          stale: after.js.includes('>one<'),
        }
      },
      expect: (v: { sameLength: boolean; sameMtime: boolean; rendered: boolean; stale: boolean }) =>
        v.sameLength && v.sameMtime && v.rendered && !v.stale,
      info: 'an mtime- and size-preserving rewrite is not served from the hit memo',
    },
    {
      /*
       * The artifact is a function of the pipeline as well as the source: after
       * the compile stage changes, every source hash still matches, so without
       * a pipeline stamp nothing invalidates and the previous output is served
       * forever. The stamp hashes the pipeline's own code by CONTENT — an install
       * re-extracts every file with a fresh mtime, which would wipe the cache CI
       * persists between jobs.
       */
      fn: async () => {
        const stamp = await getPipelineStamp()
        const m = await loadManifest()
        const svelteVersion = m?.svelteVersion ?? '5.0.0'

        /*
         * The rule is asserted with concrete stamps: this process may be running
         * from source, where the pipeline is deliberately not fingerprinted
         * (see getPipelineStamp) and every stamp-dependent expectation would be
         * vacuous.
         */
        return {
          // either a real fingerprint or a deliberate "cannot judge"
          shape: stamp === 'unknown' || stamp.length === 64,
          stable: (await getPipelineStamp()) === stamp,
          keeps: !isStaleManifest(
            { svelteVersion, pipeline: 'pipeline-a' },
            { svelteVersion, pipeline: 'pipeline-a' },
          ),
          dropsPipelineChange: isStaleManifest(
            { svelteVersion, pipeline: 'pipeline-old' },
            { svelteVersion, pipeline: 'pipeline-new' },
          ),
          dropsSvelteChange: isStaleManifest(
            { svelteVersion: '0.0.1', pipeline: 'pipeline-a' },
            { svelteVersion: '5.0.0', pipeline: 'pipeline-a' },
          ),
          // unreadable on either side never wipes a shared cache
          unreadableIsSafe:
            !isStaleManifest(
              { svelteVersion: '0.0.1', pipeline: 'pipeline-old' },
              { svelteVersion: 'unknown', pipeline: 'unknown' },
            ) &&
            !isStaleManifest(
              { svelteVersion: 'unknown', pipeline: 'unknown' },
              { svelteVersion: '5.0.0', pipeline: 'pipeline-new' },
            ),
        }
      },
      expect: (v: {
        shape: boolean
        stable: boolean
        keeps: boolean
        dropsPipelineChange: boolean
        dropsSvelteChange: boolean
        unreadableIsSafe: boolean
      }) =>
        v.shape &&
        v.stable &&
        v.keeps &&
        v.dropsPipelineChange &&
        v.dropsSvelteChange &&
        v.unreadableIsSafe,
      info: 'a changed compile pipeline invalidates the manifest; an unreadable one never does',
    },
  ] satisfies Test[],
}

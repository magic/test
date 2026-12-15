import type { Test } from '#src/types.js'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
  ] satisfies Test[],
}

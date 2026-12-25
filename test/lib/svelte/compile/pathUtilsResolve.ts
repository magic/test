import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { isSkipPattern, resolveFilePath } from '#lib/svelte/compile/pathUtils.js'

let base: string

const expectPath = (expected: () => string) => (v: string | null) => v === expected()

export default {
  beforeAll: async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'pathUtils-'))
    // plain file, no extension
    fs.writeFileSync(path.join(base, 'exact'), 'x')
    // .js file
    fs.writeFileSync(path.join(base, 'jsmod.js'), 'x')
    // directory with sibling .js file
    fs.mkdirSync(path.join(base, 'withjs'))
    fs.writeFileSync(path.join(base, 'withjs.js'), 'x')
    // directory with index.js
    fs.mkdirSync(path.join(base, 'withindex'))
    fs.writeFileSync(path.join(base, 'withindex', 'index.js'), 'x')
    // empty directory (no sibling .js, no index.js)
    fs.mkdirSync(path.join(base, 'emptydir'))
    // .svelte file without matching .js
    fs.writeFileSync(path.join(base, 'noext.svelte'), '<h1>x</h1>')
    // directory that a .js base would resolve to via the noJsExt fallback
    fs.mkdirSync(path.join(base, 'dirjs'))
  },
  afterAll: async () => {
    fs.rmSync(base, { recursive: true, force: true })
  },
  tests: [
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'exact'))
        return result
      },
      expect: expectPath(() => path.join(base, 'exact')),
      info: 'resolveFilePath returns existing extensionless file',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'jsmod'))
        return result
      },
      expect: expectPath(() => path.join(base, 'jsmod.js')),
      info: 'resolveFilePath finds .js candidate',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'withjs'))
        return result
      },
      expect: expectPath(() => path.join(base, 'withjs.js')),
      info: 'resolveFilePath prefers sibling .js over directory',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'withindex'))
        return result
      },
      expect: expectPath(() => path.join(base, 'withindex', 'index.js')),
      info: 'resolveFilePath falls back to directory index.js',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'emptydir'))
        return result
      },
      expect: null,
      info: 'resolveFilePath returns null when nothing matches',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'noext.js'))
        return result
      },
      expect: expectPath(() => path.join(base, 'noext.svelte')),
      info: 'resolveFilePath strips .js from base to find .svelte sibling',
    },
    {
      fn: async () => {
        const result = await resolveFilePath(path.join(base, 'dirjs.js'))
        return result
      },
      expect: null,
      info: 'resolveFilePath skips directory noJsExt candidate',
    },
    {
      fn: () => isSkipPattern(''),
      expect: true,
      info: 'isSkipPattern true for empty spec',
    },
    {
      fn: () => isSkipPattern('./relative'),
      expect: true,
      info: 'isSkipPattern true for ./ spec',
    },
    {
      fn: () => isSkipPattern('../parent'),
      expect: true,
      info: 'isSkipPattern true for ../ spec',
    },
    {
      fn: () => isSkipPattern('$lib/thing'),
      expect: true,
      info: 'isSkipPattern true for $ spec',
    },
    {
      fn: () => isSkipPattern('/absolute'),
      expect: true,
      info: 'isSkipPattern true for / spec',
    },
    {
      fn: () => isSkipPattern('pkg/sub'),
      expect: false,
      info: 'isSkipPattern false for bare spec',
    },
  ],
}

import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { compileSvelteJs } from '#src/lib/svelte/compile/compileSvelteJs.js'

const RUNE_MODULE = `let count = $state(0)

export const inc = () => {
  count += 1
}

export const get = () => count
`

export default [
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-sveltejs-'))
      try {
        const file = path.join(dir, 'counter.svelte.js')
        await fs.writeFile(file, RUNE_MODULE)
        const url = await compileSvelteJs(file)
        return [url.startsWith('file://'), url.endsWith('.mjs')]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === true,
    info: 'compileSvelteJs compiles a rune-bearing .svelte.js to a temp .mjs URL',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-sveltejs-'))
      try {
        const file = path.join(dir, 'inline.svelte.js')
        const url = await compileSvelteJs(file, RUNE_MODULE)
        const code = await fs.readFile(new URL(url), 'utf-8')
        return [!code.includes('$state('), code.includes('inc')]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === true,
    info: 'the source parameter skips the file read and the runes are compiled away',
  },
] satisfies Test[]

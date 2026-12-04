import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
import { compileSvelte } from '#src/lib/svelte/compile/compileSvelte.js'

export default [
  {
    fn: async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svelte-compile-'))
      const filePath = path.join(dir, 'Test.svelte')
      fs.writeFileSync(filePath, '<h1>hi</h1>')
      try {
        return await compileSvelte(filePath)
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: has.properties({ js: is.str }),
    info: 'compileSvelte compiles a simple .svelte file and returns a js string',
  },
] satisfies TestCase[]

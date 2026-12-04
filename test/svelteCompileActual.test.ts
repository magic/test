import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { compileSvelte } from '#src/lib/svelte/compile/compileSvelte.js'

export default [
  {
    fn: async () => {
      // Create a temporary .svelte file with simple content
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svelte-compile-'))
      const filePath = path.join(dir, 'Test.svelte')
      fs.writeFileSync(filePath, '<h1>hi</h1>')

      try {
        const result = await compileSvelte(filePath)
        if (typeof result.js !== 'string') throw new Error('result.js is not a string')
        // css may be null or an object; both acceptable
        return true
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    info: 'compileSvelte compiles a simple .svelte file',
  },
]

import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { barrelCache, pendingPromises } from '#lib/caches/cache.js'
import { compileBarrel } from '#lib/svelte/compile/compileBarrel.js'
import { compileSvelte } from '#lib/svelte/compile/compileSvelte.js'
import { getSvelteExports } from '#lib/svelte/compile/getSvelteExports.js'
import { processImports } from '#lib/svelte/compile/processImports.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const indexBarrel = path.join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'src',
  'lib',
  'svelte',
  'testFixtures',
  'barrelFixtures',
  'Index.svelte.js',
)

let base: string

export default {
  beforeAll: async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'compile-branches-'))
    fs.writeFileSync(path.join(base, 'A.svelte'), '<h1>A</h1>')
    fs.writeFileSync(path.join(base, 'B.svelte'), '<h1>B</h1>')
    fs.writeFileSync(
      path.join(base, 'Batch.svelte.js'),
      ["export * from './A.svelte'", "export { default as B } from './B.svelte'"].join('\n'),
    )
    fs.writeFileSync(
      path.join(base, 'Self.js'),
      "import { me } from './Self.js'\nexport const me = 42\n",
    )
    fs.writeFileSync(path.join(base, 'style.css'), '.x { color: red }\n')
    fs.writeFileSync(
      path.join(base, 'WithCss.svelte'),
      '<script>import "./style.css"</script>\n<h1>x</h1>',
    )
    fs.writeFileSync(
      path.join(base, 'Imports.svelte'),
      "<script>import A from './A.svelte'</script>\n<A />",
    )
  },
  afterAll: async () => {
    fs.rmSync(base, { recursive: true, force: true })
  },
  tests: [
    {
      fn: async () => {
        const exports = await getSvelteExports(path.join(base, 'Batch.svelte.js'))
        return exports.map(e => e.name).sort()
      },
      expect: ['A', 'B'],
      info: 'getSvelteExports handles export * from svelte (batch) and default-as-alias',
    },
    {
      fn: async () => {
        const exports = await getSvelteExports(path.join(base, 'Batch.svelte.js'))
        const b = exports.find(e => e.name === 'B')
        return b?.isDefaultReexport
      },
      expect: true,
      info: 'getSvelteExports marks default-as-alias exports as isDefaultReexport',
    },
    {
      fn: async () => {
        const p = path.join(base, 'Batch.svelte.js')
        const [r1, r2] = await Promise.all([getSvelteExports(p), getSvelteExports(p)])
        return { same: JSON.stringify(r1) === JSON.stringify(r2) }
      },
      expect: (v: { same: boolean }) => v.same,
      info: 'getSvelteExports dedups concurrent calls via pendingPromises',
    },
    {
      fn: async () => {
        // After a barrel compile, getSvelteExports should hit the barrelCache
        barrelCache.delete(indexBarrel)
        await compileBarrel(indexBarrel)
        const exports = await getSvelteExports(indexBarrel)
        return exports.map(e => e.name).sort()
      },
      expect: ['TestComponent', 'TitleComponent'],
      info: 'getSvelteExports returns barrelCache entry after compileBarrel',
    },
    {
      fn: async () => {
        const result = await compileSvelte(path.join(base, 'Imports.svelte'), {
          processImports: true,
        })
        return {
          rewritten: !result.js.includes("from './A.svelte'"),
          referencesTarget: result.js.includes('A.svelte'),
        }
      },
      expect: (v: { rewritten: boolean; referencesTarget: boolean }) =>
        v.rewritten && v.referencesTarget,
      info: 'compileSvelte with processImports rewrites svelte imports to compiled targets',
    },
    {
      fn: async () => {
        const p = path.join(base, 'A.svelte')
        const [r1, r2] = await Promise.all([compileSvelte(p), compileSvelte(p)])
        return { same: r1.js === r2.js }
      },
      expect: (v: { same: boolean }) => v.same,
      info: 'compileSvelte dedups concurrent compiles for the same file',
    },
    {
      fn: async () => {
        const selfPath = path.join(base, 'Self.js')
        const code = await fs.promises.readFile(selfPath, 'utf-8')
        const processed = await processImports(code, selfPath)
        return processed === code
      },
      expect: true,
      info: 'processImports keeps self-referencing imports intact',
    },
    {
      fn: async () => {
        // processImports operates on compiled JS: a CSS side-effect import
        // in plain JS must be dropped entirely
        const compPath = path.join(base, 'WithCss.svelte')
        const code = "import './style.css'\nconst x = 1\nexport { x }\n"
        const processed = await processImports(code, compPath)
        return processed.includes('style.css')
      },
      expect: false,
      info: 'processImports drops CSS side-effect imports',
    },
    {
      fn: async () => {
        // A cached entry pointing at a deleted wrapper must fall through to a recompile
        barrelCache.set(indexBarrel, {
          exports: [],
          wrapperAbsPath: path.join(base, 'does-not-exist.js'),
        })
        const result = await compileBarrel(indexBarrel)
        return result.js.includes('TestComponent')
      },
      expect: true,
      info: 'compileBarrel recompiles when cached wrapper file is missing',
    },
    {
      fn: async () => {
        // A pending promise whose wrapper is missing must fall through to a recompile
        barrelCache.delete(indexBarrel)
        const key = `barrel:${indexBarrel}`
        pendingPromises.set(
          key,
          Promise.resolve({
            filePath: indexBarrel,
            js: '',
            wrapperAbsPath: path.join(base, 'also-missing.js'),
          }),
        )
        const result = await compileBarrel(indexBarrel)
        const cleanedUp = !pendingPromises.has(key)
        return { hasComponent: result.js.includes('TestComponent'), cleanedUp }
      },
      expect: (v: { hasComponent: boolean; cleanedUp: boolean }) => v.hasComponent && v.cleanedUp,
      info: 'compileBarrel recompiles when pending wrapper is missing and cleans up the entry',
    },
  ] satisfies TestCase[],
}

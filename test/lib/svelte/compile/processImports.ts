import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'
import is from '@magic/types'

import { has } from '#lib/has.js'
import { processImports } from '#lib/svelte/compile/processImports.js'

const tmpFile = (name: string): string => path.join(os.tmpdir(), `pi-test-${Date.now()}-${name}`)

const stamp = Date.now()

/** Writes a real asset fixture next to the (virtual) source file and runs
 *  processImports over `code`, cleaning the fixture up afterwards. */
const withAsset = async <T>(
  ext: string,
  code: string,
  srcName: string,
  fn: (assetPath: string, out: string) => T,
): Promise<T> => {
  const asset = path.join(os.tmpdir(), `pi-test-asset-${stamp}-${srcName}${ext}`)
  fs.writeFileSync(asset, ext === '.svg' ? '<svg></svg>' : 'x')
  try {
    const out = await processImports(code, tmpFile(`${srcName}-src.ts`))
    return fn(asset, out)
  } finally {
    fs.rmSync(asset, { force: true })
  }
}

export default [
  {
    fn: async () => {
      const code = `import './app.css'\nexport const x = 1\n`
      const out = await processImports(code, tmpFile('css-drop.ts'))
      return out
    },
    expect: has.not.string('app.css'),
    info: 'drops side-effect CSS imports (no Node.js equivalent)',
  },
  {
    fn: async () => {
      const code = `import './app.css'\nexport const x = 1\n`
      const out = await processImports(code, tmpFile('css-drop2.ts'))
      return out
    },
    expect: has.string('export const x = 1'),
    info: 'keeps the rest of the module when dropping a CSS import',
  },
  {
    fn: async () => {
      const code = `import './styles.css?inline'\nexport const y = 2\n`
      const out = await processImports(code, tmpFile('css-query.ts'))
      return out
    },
    expect: has.not.string('styles.css'),
    info: 'drops side-effect CSS imports with query strings',
  },
  {
    fn: async () => {
      const code = `import './polyfill.js'\nexport const z = 3\n`
      const out = await processImports(code, tmpFile('js-keep.ts'))
      return out
    },
    expect: has.string("import './polyfill.js'"),
    info: 'keeps side-effect JS imports (they resolve natively in Node)',
  },
  {
    fn: async () => {
      const code = `import './missing.css'\nconst a = 1\n`
      const out = await processImports(code, tmpFile('css-missing.ts'))
      return out
    },
    expect: [is.str, has.not.string('missing.css')],
    info: 'drops CSS imports even when the file does not exist',
  },
  {
    fn: async () => {
      const code = `import * as c from '../../caches/LRUCache.js'\nexport const w = 4\n`
      const source = path.join(
        process.cwd(),
        'src',
        'lib',
        'svelte',
        'compile',
        'processImports.ts',
      )
      const out = await processImports(code, source)
      return out
    },
    expect: [has.not.string("'../../caches/LRUCache.js'"), has.matches(/import \* as c from '/)],
    info: 'rewrites resolvable imports to their compiled path',
  },
  {
    fn: async () => {
      const code = `import D, { LRUCache } from '../../caches/LRUCache.js'\nexport const w = D\n`
      const source = path.join(
        process.cwd(),
        'src',
        'lib',
        'svelte',
        'compile',
        'processImports.ts',
      )
      const out = await processImports(code, source)
      return out
    },
    expect: [
      has.not.string("'../../caches/LRUCache.js'"),
      has.matches(/import D, \{ LRUCache \} from 'file:\/\//),
    ],
    info: 'rewrites mixed default+named imports without dropping the default binding',
  },
  // ---- binary asset imports (bundler semantics: the module form is a url) ----
  {
    fn: async () =>
      withAsset(
        '.svg',
        `import favicon from './pi-test-asset-${stamp}-img.svg'
export const x = favicon
`,
        'img',
        (_asset, out) => out,
      ),
    expect: [has.matches(/const favicon = 'file:\/\/.*\.svg';/), has.not.string('import favicon')],
    info: 'default asset imports become url-string const declarations',
  },
  {
    fn: async () => {
      const code = `import './pi-test-asset-${stamp}-gone.png'
export const x = 1
`
      const out = await processImports(code, tmpFile('asset-side-effect.ts'))
      return out
    },
    expect: [has.not.string('.png'), has.string('export const x = 1')],
    info: 'drops side-effect asset imports like CSS',
  },
  {
    fn: async () =>
      withAsset(
        '.jpg',
        `import * as icon from './pi-test-asset-${stamp}-img2.jpg'
export const x = icon
`,
        'img2',
        (_asset, out) => out,
      ),
    expect: [
      has.matches(/const icon = \{ default: 'file:\/\/.*\.jpg' \};/),
      has.not.string('import * as icon'),
    ],
    info: 'namespace asset imports become { default: url } declarations',
  },
  {
    fn: async () => {
      const code = `import type { Path } from '$app/types'
import { goto } from '$app/navigation'
export const f = (p: Path) => goto(p)
`
      const out = await processImports(code, tmpFile('type-only-app-import.ts'))
      return out
    },
    expect: [
      has.string(`import type { Path } from '$app/types'`),
      has.not.string('types.js'),
      has.matches(/import \{ goto \} from '[^']*shims\/\$app\/navigation(\.ts|\.js)?'/),
    ],
    info: 'type-only $app imports stay untouched for the TS stripper while value imports still resolve to shims',
  },
  {
    fn: async () => {
      const code = `import { type Foo, goto } from '$app/navigation'
export const f = () => goto('/x')
`
      const out = await processImports(code, tmpFile('mixed-type-specifier.ts'))
      return out
    },
    expect: [
      has.not.string('Foo'),
      has.matches(/import \{ goto \} from '[^']*shims\/\$app\/navigation(\.ts|\.js)?'/),
    ],
    info: 'type-marked specifiers are dropped from mixed imports before the shim rewrite',
  },
]

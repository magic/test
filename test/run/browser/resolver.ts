import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { buildGraph, getImportSpecifiers } from '#src/run/browser/resolver/index.js'
import { setProjectAliases, resolveSpecifier } from '#src/run/browser/resolver/resolveSpecifier.js'

/** An importer path inside THIS repo (its package.json owns #src/#lib). */
const repoImporter = path.join(process.cwd(), 'test', 'run', 'someFile.ts')

export default [
  // --- resolveSpecifier ------------------------------------------------------
  {
    fn: () => {
      const r = resolveSpecifier('node:fs', repoImporter)
      return 'error' in r && r.error.includes('node builtin')
    },
    expect: true,
    info: 'node: builtins are rejected (cannot run in a browser)',
  },
  {
    fn: () => {
      const r = resolveSpecifier('./styles.css', repoImporter)
      return 'error' in r && r.error.includes('asset')
    },
    expect: true,
    info: 'non-JS assets are rejected',
  },
  {
    fn: () => {
      const r = resolveSpecifier('@magic/types', repoImporter)
      return 'file' in r && r.file.endsWith('@magic/types/src/index.js')
    },
    expect: true,
    info: 'bare specifier resolves via the importer\u0027s package context',
  },
  {
    fn: () => {
      // # aliases resolve against the importer's package imports field
      const r = resolveSpecifier('#src/run/browser/filter.js', repoImporter)
      return 'file' in r && r.file.endsWith(path.join('src', 'run', 'browser', 'filter.ts'))
    },
    expect: true,
    info: '#-alias resolves via the importer\u0027s package (not the resolver\u0027s)',
  },
  {
    fn: () => {
      // TS-ESM convention: source writes ./x.js, disk has x.ts
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-resolver-'))
      const tsFile = path.join(dir, 'x.ts')
      fs.writeFileSync(tsFile, 'export const x = 1\n')
      const importer = path.join(dir, 'y.ts')
      fs.writeFileSync(importer, 'import { x } from "./x.js"\n')
      const r = resolveSpecifier('./x.js', importer)
      const ok = 'file' in r && r.file === tsFile
      fs.rmSync(dir, { recursive: true, force: true })
      return ok
    },
    expect: true,
    info: 'relative .js resolves to the .ts file on disk',
  },

  // --- getImportSpecifiers ---------------------------------------------------
  {
    fn: () => {
      const code = [
        "import a from './a.js'",
        "export { b } from './b.js'",
        "export * from './c.js'",
        "const lazy = async () => await import('./dyn.js')",
        "function f() { if (x) { return import('./cond.js') } }",
        'import(`./template.js`)',
        'import(maybeVar)',
        "import type { Thing } from './types-only.js'",
        "export type { Other } from './types-only-2.js'",
      ].join('\n')
      const specs = getImportSpecifiers(code, 'f.ts')
      return (
        specs.includes('./a.js') &&
        specs.includes('./b.js') &&
        specs.includes('./c.js') &&
        specs.includes('./dyn.js') &&
        specs.includes('./cond.js') &&
        !specs.some(s => s.includes('template')) &&
        !specs.includes('maybeVar') &&
        !specs.some(s => s.includes('types-only'))
      )
    },
    expect: true,
    info: 'static + nested dynamic imports collected; template-literal/non-literal/type-only skipped',
  },

  {
    fn: () => {
      // Importer OUTSIDE this repo's package: bare + `#` resolution must
      // walk from the importer (import.meta.resolve ignores its parent arg
      // in sync Node, so the resolver implements the walk itself)
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.resolve-fixture-'))
      try {
        fs.writeFileSync(
          path.join(dir, 'package.json'),
          JSON.stringify({ name: 'fixture', imports: { '#lib/*': './lib/*' } }),
        )
        fs.mkdirSync(path.join(dir, 'node_modules', 'fake-pkg'), { recursive: true })
        fs.writeFileSync(
          path.join(dir, 'node_modules', 'fake-pkg', 'package.json'),
          JSON.stringify({
            name: 'fake-pkg',
            exports: { '.': { import: './main.js' }, './sub': './sub.js' },
          }),
        )
        fs.writeFileSync(
          path.join(dir, 'node_modules', 'fake-pkg', 'main.js'),
          'export const main = 1\n',
        )
        fs.writeFileSync(
          path.join(dir, 'node_modules', 'fake-pkg', 'sub.js'),
          'export const sub = 1\n',
        )
        fs.mkdirSync(path.join(dir, 'lib'))
        fs.writeFileSync(path.join(dir, 'lib', 'thing.ts'), 'export const thing = 1\n')
        const importer = path.join(dir, 'entry.ts')
        fs.writeFileSync(importer, '')
        const a = resolveSpecifier('#lib/thing.js', importer)
        const b = resolveSpecifier('fake-pkg', importer)
        const c = resolveSpecifier('fake-pkg/sub', importer)
        const ok =
          'file' in a &&
          a.file === path.join(dir, 'lib', 'thing.ts') &&
          'file' in b &&
          b.file === path.join(dir, 'node_modules', 'fake-pkg', 'main.js') &&
          'file' in c &&
          c.file === path.join(dir, 'node_modules', 'fake-pkg', 'sub.js')
        return ok
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'importer-relative bare + # resolution from outside the resolver package',
  },

  {
    fn: () => {
      // MAGIC_TEST_BROWSER_ALIAS: virtual modules map to a stub file
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.alias-fixture-'))
      const prev = process.env.MAGIC_TEST_BROWSER_ALIAS
      try {
        fs.writeFileSync(path.join(dir, 'stub.js'), 'export const page = {}\n')
        process.env.MAGIC_TEST_BROWSER_ALIAS = `$app/state=${dir}/stub.js;$app/*=${dir}/stub.js`
        const importer = path.join(dir, 'entry.ts')
        fs.writeFileSync(importer, '')
        const a = resolveSpecifier('$app/state', importer)
        const b = resolveSpecifier('$app/navigation', importer)
        const ok =
          'file' in a &&
          a.file === path.join(dir, 'stub.js') &&
          'file' in b &&
          b.file === path.join(dir, 'stub.js')
        return ok
      } finally {
        if (prev === undefined) {
          delete process.env.MAGIC_TEST_BROWSER_ALIAS
        } else {
          process.env.MAGIC_TEST_BROWSER_ALIAS = prev
        }
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'MAGIC_TEST_BROWSER_ALIAS maps virtual modules (exact + prefix) to stub files',
  },

  {
    fn: () => {
      // http(s) alias targets pass through as remote modules — no disk check
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.alias-url-fixture-'))
      const prev = process.env.MAGIC_TEST_BROWSER_ALIAS
      try {
        process.env.MAGIC_TEST_BROWSER_ALIAS =
          'three=http://localhost:8006/three.js;three/addons/*=http://localhost:8006/addons/*'
        const importer = path.join(dir, 'entry.ts')
        fs.writeFileSync(importer, '')
        const a = resolveSpecifier('three', importer)
        const b = resolveSpecifier('three/addons/loaders/GLTFLoader.js', importer)
        const c = resolveSpecifier('https://cdn.example.com/mod.js', importer)
        const ok =
          'url' in a &&
          a.url === 'http://localhost:8006/three.js' &&
          'url' in b &&
          b.url === 'http://localhost:8006/addons/loaders/GLTFLoader.js' &&
          'url' in c &&
          c.url === 'https://cdn.example.com/mod.js'
        return ok
      } finally {
        if (prev === undefined) {
          delete process.env.MAGIC_TEST_BROWSER_ALIAS
        } else {
          process.env.MAGIC_TEST_BROWSER_ALIAS = prev
        }
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'http(s) alias targets (exact + prefix) resolve to remote urls; native http(s) specifiers pass through',
  },

  {
    fn: () => {
      // project aliases (the vite config resolve.alias, seeded by the runner):
      // exact + subpath-prefix string finds and RegExp finds, file + url targets
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.project-alias-fixture-'))
      try {
        fs.writeFileSync(path.join(dir, 'stub.js'), 'export const demo = {}\n')
        setProjectAliases([
          { find: '$demo', replacement: path.join(dir, 'stub.js') },
          { find: 'three/addons', replacement: 'http://localhost:8006/addons' },
          { find: /^three$/, replacement: 'http://localhost:8006/three.js' },
        ])
        const importer = path.join(dir, 'entry.ts')
        fs.writeFileSync(importer, '')
        const a = resolveSpecifier('$demo', importer)
        const b = resolveSpecifier('three/addons/loaders/GLTFLoader.js', importer)
        const c = resolveSpecifier('three', importer)
        const ok =
          'file' in a &&
          a.file === path.join(dir, 'stub.js') &&
          'url' in b &&
          b.url === 'http://localhost:8006/addons/loaders/GLTFLoader.js' &&
          'url' in c &&
          c.url === 'http://localhost:8006/three.js'
        return ok
      } finally {
        setProjectAliases([])
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'project vite config aliases resolve (exact, subpath prefix, RegExp find)',
  },

  {
    fn: () => {
      // env pairs win over project aliases — MAGIC_TEST_BROWSER_ALIAS stays
      // the escape hatch even when the vite config defines the same specifier
      const prev = process.env.MAGIC_TEST_BROWSER_ALIAS
      try {
        process.env.MAGIC_TEST_BROWSER_ALIAS = 'three=http://example.com/other.js'
        setProjectAliases([{ find: /^three$/, replacement: 'http://localhost:8006/three.js' }])
        const r = resolveSpecifier('three', repoImporter)
        return 'url' in r && r.url === 'http://example.com/other.js'
      } finally {
        if (prev === undefined) {
          delete process.env.MAGIC_TEST_BROWSER_ALIAS
        } else {
          process.env.MAGIC_TEST_BROWSER_ALIAS = prev
        }
        setProjectAliases([])
      }
    },
    expect: true,
    info: 'MAGIC_TEST_BROWSER_ALIAS pairs win over project (vite config) aliases',
  },

  // --- buildGraph ------------------------------------------------------------
  {
    fn: () => {
      // A self-contained fixture INSIDE the repo tree: relative-only imports,
      // so no node_modules dependency. The .js->.ts fallback must carry the
      // whole walk (entry -> dep), and relative specifiers stay out of the
      // import map (they resolve natively via /@fs urls).
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.graph-fixture-'))
      try {
        fs.writeFileSync(path.join(dir, 'dep.ts'), 'export const dep = () => 1\n')
        const entry = path.join(dir, 'entry.ts')
        fs.writeFileSync(
          entry,
          [
            "import { dep } from './dep.js'",
            "const lazy = async () => await import('./dep.js')",
            'export default [{ fn: dep, expect: 1, browser: true }]',
            '',
          ].join('\n'),
        )
        const graph = buildGraph(entry)
        return Object.keys(graph.importMap).length === 0
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'buildGraph: relative-only graph resolves (incl. dynamic import), empty import map',
  },
  {
    fn: () => {
      // Bare specifier in the graph -> import map entry (served /@fs url)
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.graph-fixture-'))
      try {
        const entry = path.join(dir, 'entry.ts')
        fs.writeFileSync(
          entry,
          [
            "import is from '@magic/types'",
            'export default [{ fn: () => is.string("x"), expect: true, browser: true }]',
            '',
          ].join('\n'),
        )
        const graph = buildGraph(entry)
        const url = graph.importMap['@magic/types']
        return typeof url === 'string' && url.startsWith('/@fs') && url.includes('@magic/types')
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'buildGraph: bare specifier lands in the import map as an /@fs url',
  },
  {
    fn: () => {
      // URL-aliased specifier in the graph -> import map entry pointing at the
      // remote url; the walk never fetches or resolves it on disk
      const dir = fs.mkdtempSync(path.join(process.cwd(), '.graph-url-fixture-'))
      const prev = process.env.MAGIC_TEST_BROWSER_ALIAS
      try {
        process.env.MAGIC_TEST_BROWSER_ALIAS = 'three=http://localhost:8006/three.js'
        const entry = path.join(dir, 'entry.ts')
        fs.writeFileSync(
          entry,
          [
            "import { Mesh } from 'three'",
            'export default [{ fn: () => typeof Mesh, expect: "function", browser: true }]',
            '',
          ].join('\n'),
        )
        const graph = buildGraph(entry)
        return graph.importMap['three'] === 'http://localhost:8006/three.js'
      } finally {
        if (prev === undefined) {
          delete process.env.MAGIC_TEST_BROWSER_ALIAS
        } else {
          process.env.MAGIC_TEST_BROWSER_ALIAS = prev
        }
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'buildGraph: url-aliased specifier lands in the import map as the remote url (never walked)',
  },
]

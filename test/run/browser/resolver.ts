import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { buildGraph, getImportSpecifiers } from '#src/run/browser/resolver/index.js'
import { resolveSpecifier } from '#src/run/browser/resolver/resolveSpecifier.js'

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
]

import type { Test } from '#src/types.js'

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { has } from '#lib/has.js'
import { resolvePackageExport } from '#lib/svelte/compile/resolvePackageExport.js'

// resolvePackageExport locates a package with createRequire(sourceDir), so
// every case builds a real node_modules tree in a temp dir and resolves from
// there. Names are unique per case: the module memoises nodeModulesPath by
// package name and results by (spec, sourceDir).
let n = 0
const withPkg = async (
  spec: { pkg: Record<string, unknown>; files?: Record<string, string> },
  fn: (sourceDir: string, pkg: string) => Promise<unknown>,
): Promise<unknown> => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'magic-pkgexp-'))
  const pkg = `fake-pkgexp-${process.pid}-${n++}`
  const base = path.join('node_modules', pkg)
  const all: Record<string, string> = {
    [`${base}/package.json`]: JSON.stringify({ name: pkg, version: '1.0.0', ...spec.pkg }),
  }
  for (const [rel, content] of Object.entries(spec.files ?? {})) {
    all[`${base}/${rel}`] = content
  }
  for (const [rel, content] of Object.entries(all)) {
    const full = path.join(root, rel)
    await mkdir(path.dirname(full), { recursive: true })
    await writeFile(full, content)
  }
  try {
    return await fn(root, pkg)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

const SVELTE = '<script>\nexport let name = "x"\n</script>\n<div>{name}</div>\n'

// `import`/`default` is what the resolver reads as the node entry; `require`
// alone is NOT in its importPath chain, so these use `default`.
const ENTRY = (entry: string, svelte: string) => ({
  default: entry,
  svelte,
})

export default [
  // ---- getPackageName null paths -----------------------------------------
  {
    fn: async () => resolvePackageExport('@scope-only', process.cwd()),
    expect: has.properties({ resolvedPath: null, isSvelteOnly: false }),
    info: 'a scoped spec with no subpath yields no package name',
  },
  {
    fn: async () => resolvePackageExport('@', process.cwd()),
    expect: has.properties({ resolvedPath: null, isSvelteOnly: false }),
    info: 'a bare @ yields no package name',
  },

  // ---- root export as a plain string -------------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: './lib/main.js' },
          files: { 'lib/main.js': 'export const a = 1\n' },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('lib/main.js') && v.isSvelteOnly === false,
    info: 'a string exports field resolves through the fallback candidates',
  },

  // ---- string "." export --------------------------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': './index.js' } },
          files: { 'index.js': 'export const a = 1\n' },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('index.js') && v.isSvelteOnly === false,
    info: 'a string "." export resolves directly',
  },

  // ---- entry re-exports a .svelte file ------------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': `export { default as Foo } from './Foo.svelte'\n`,
            'Foo.svelte': SVELTE,
            'svelte.js': `export { default as Bar } from './Bar.svelte'\n`,
            'Bar.svelte': SVELTE,
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: {
      resolvedPath: string | null
      isSvelteOnly: boolean
      hasSvelteReExports?: boolean
    }) =>
      !!v.resolvedPath?.endsWith('index.js') &&
      v.isSvelteOnly === true &&
      v.hasSvelteReExports === true,
    info: 'an entry that re-exports a .svelte file is flagged svelte-only',
  },

  // ---- entry plain, svelte condition re-exports ---------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': 'export const plain = 1\n',
            'svelte.js': `export * from './X.svelte'\n`,
            'X.svelte': SVELTE,
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('svelte.js') && v.isSvelteOnly === true,
    info: 'falls back to the svelte condition when the entry has no svelte re-exports',
  },

  // ---- neither condition has svelte content -------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': { default: './index.js' } } },
          files: { 'index.js': 'export const plain = 1\n' },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: has.properties({ resolvedPath: null, isSvelteOnly: false }),
    info: 'a plain package with no svelte condition is not svelte-only',
  },

  // ---- svelte condition points at a missing file --------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': { default: './index.js', svelte: './missing.js' } } },
          files: { 'index.js': 'export const plain = 1\n' },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: has.properties({ resolvedPath: null, isSvelteOnly: false }),
    info: 'an unresolvable svelte condition yields nothing',
  },

  // ---- transitive: entry -> mid.js -> .svelte (export star) ---------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': `export * from './mid.js'\n`,
            'mid.js': `export { default as Y } from './Y.svelte'\n`,
            'Y.svelte': SVELTE,
            'svelte.js': 'export const s = 1\n',
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('index.js') && v.isSvelteOnly === true,
    info: 'svelte re-exports are found transitively through a .js barrel',
  },

  // ---- transitive through a named re-export chain -------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': `export { A } from './a.js'\n`,
            'a.js': `export { B } from './b.js'\n`,
            'b.js': `export { default as C } from './C.svelte'\n`,
            'C.svelte': SVELTE,
            'svelte.js': 'export const s = 1\n',
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('index.js') && v.isSvelteOnly === true,
    info: 'a named re-export chain reaches the .svelte file',
  },

  // ---- svelte runes in the svelte condition -------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': 'export const plain = 1\n',
            'svelte.js': 'export const count = $state(0)\n',
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('svelte.js') && v.isSvelteOnly === true,
    info: 'runes in the svelte condition mark the package svelte-only',
  },

  // ---- a cycle in the re-export graph must terminate ----------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': `export * from './cyc.js'\n`,
            'cyc.js': `export * from './index.js'\n`,
            'svelte.js': 'export const s = 1\n',
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { isSvelteOnly: unknown }) => typeof v.isSvelteOnly === 'boolean',
    info: 'a re-export cycle terminates instead of looping forever',
  },

  // ---- a .svelte.js module counts as svelte content -----------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': 'export const plain = 1\n',
            'svelte.js': `export { thing } from './thing.svelte.js'\n`,
            'thing.svelte.js': 'export const thing = 1\n',
          },
        },
        (dir, pkg) => resolvePackageExport(pkg, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('svelte.js') && v.isSvelteOnly === true,
    info: 'a named re-export of a .svelte.js module is svelte content',
  },

  // ---- subpath exports -----------------------------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: {
            main: './index.js',
            exports: { '.': './index.js', './button': './lib/button.svelte' },
          },
          files: { 'index.js': 'export const a = 1\n', 'lib/button.svelte': SVELTE },
        },
        (dir, pkg) => resolvePackageExport(`${pkg}/button`, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('button.svelte') && v.isSvelteOnly === true,
    info: 'a subpath export pointing at .svelte is svelte-only',
  },
  {
    fn: () =>
      withPkg(
        {
          pkg: {
            main: './index.js',
            exports: { '.': './index.js', './thing': { import: './thing.js' } },
          },
          files: { 'index.js': 'export const a = 1\n', 'thing.js': 'export const b = 2\n' },
        },
        (dir, pkg) => resolvePackageExport(`${pkg}/thing`, dir),
      ),
    expect: has.properties({ resolvedPath: null, isSvelteOnly: false }),
    info: 'a subpath with an import condition is left to Node',
  },
  {
    fn: () =>
      withPkg(
        {
          pkg: {
            main: './index.js',
            exports: { '.': './index.js', './thing': { svelte: './thing.js' } },
          },
          files: { 'index.js': 'export const a = 1\n', 'thing.js': 'export const b = 2\n' },
        },
        (dir, pkg) => resolvePackageExport(`${pkg}/thing`, dir),
      ),
    expect: (v: { resolvedPath: string | null; isSvelteOnly: boolean }) =>
      !!v.resolvedPath?.endsWith('thing.js') && v.isSvelteOnly === true,
    info: 'a subpath with only a svelte condition is svelte-only',
  },
  {
    // the subpath fallback candidates carry no extension, so they only match
    // extensionless files — document that instead of guessing .js
    fn: () =>
      withPkg(
        {
          pkg: {
            main: './index.js',
            exports: { '.': './index.js', './thing': { types: './thing.d.ts' } },
          },
          files: { 'index.js': 'export const a = 1\n', 'lib/thing': 'export const b = 2\n' },
        },
        (dir, pkg) => resolvePackageExport(`${pkg}/thing`, dir),
      ),
    expect: (v: { resolvedPath: string | null }) => !!v.resolvedPath?.endsWith('lib/thing'),
    info: 'a subpath with no usable condition falls back to the extensionless candidates',
  },
  {
    fn: () =>
      withPkg(
        {
          pkg: { main: './index.js', exports: { '.': './index.js', './plain': 42 } },
          files: { 'index.js': 'export const a = 1\n', 'plain.js': 'export const b = 2\n' },
        },
        (dir, pkg) => resolvePackageExport(`${pkg}/plain`, dir),
      ),
    expect: (v: { resolvedPath: unknown }) =>
      v.resolvedPath === null || typeof v.resolvedPath === 'string',
    info: 'a non-string subpath export does not throw',
  },

  // ---- malformed package.json ---------------------------------------------
  {
    fn: async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), 'magic-pkgbad-'))
      const dir = path.join(root, 'node_modules', 'fake-pkgexp-bad')
      await mkdir(dir, { recursive: true })
      await writeFile(path.join(dir, 'package.json'), '{ not json')
      try {
        return await resolvePackageExport('fake-pkgexp-bad', root)
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    },
    expect: (v: { isSvelteOnly: unknown }) => typeof v.isSvelteOnly === 'boolean',
    info: 'an unparseable package.json does not throw',
  },

  // ---- caching -------------------------------------------------------------
  {
    fn: () =>
      withPkg(
        {
          pkg: { exports: { '.': ENTRY('./index.js', './svelte.js') } },
          files: {
            'index.js': `export { default as Foo } from './Foo.svelte'\n`,
            'Foo.svelte': SVELTE,
            'svelte.js': 'export const s = 1\n',
          },
        },
        async (dir, pkg) => {
          const a = await resolvePackageExport(pkg, dir)
          const b = await resolvePackageExport(pkg, dir)
          return { same: a.resolvedPath === b.resolvedPath && a.isSvelteOnly === b.isSvelteOnly }
        },
      ),
    expect: (v: { same: boolean }) => v.same,
    info: 'repeated resolution of the same spec is cached and consistent',
  },
] satisfies Test[]

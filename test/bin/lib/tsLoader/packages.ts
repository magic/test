import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import {
  findNearestPackageJsonSync,
  resolveImportMapSpecifierSync,
} from '#src/bin/lib/tsLoader/packages.js'

/** A project fixture: package.json with imports + real target files. */
const makeFixture = async (): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-pkgsync-'))
  await fs.mkdir(path.join(dir, 'src', 'lib', 'forms'), { recursive: true })
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'pkg-sync-fixture',
      type: 'module',
      imports: {
        '#exact': './src/lib/exact.js',
        '#lib/*': './src/lib/*.js',
        '#forms': './src/lib/forms',
      },
    }),
  )
  await fs.writeFile(path.join(dir, 'src', 'lib', 'exact.ts'), 'export const e = 1\n')
  await fs.writeFile(path.join(dir, 'src', 'lib', 'thing.ts'), 'export const t = 1\n')
  await fs.writeFile(path.join(dir, 'src', 'lib', 'forms', 'Button.svelte'), '<p>b</p>\n')
  await fs.writeFile(path.join(dir, 'src', 'lib', 'forms', 'index.ts'), 'export const i = 1\n')
  return dir
}

export default [
  {
    fn: async () => {
      const dir = await makeFixture()
      try {
        const found = findNearestPackageJsonSync(path.join(dir, 'src', 'lib', 'thing.ts'))
        return found === path.join(dir, 'package.json')
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'findNearestPackageJsonSync walks up to the fixture root',
  },
  {
    fn: () => {
      const fallback = path.resolve(process.cwd(), 'package.json')
      return [
        findNearestPackageJsonSync('relative/path.ts') === fallback,
        findNearestPackageJsonSync('/nonexistent/deep/path.ts') === fallback,
      ]
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === true,
    info: 'non-absolute and package-less paths fall back to the cwd package.json',
  },
  {
    fn: async () => {
      const dir = await makeFixture()
      try {
        const pkgJson = path.join(dir, 'package.json')
        return [
          resolveImportMapSpecifierSync('#exact', pkgJson) ===
            path.join(dir, 'src', 'lib', 'exact.ts'),
          resolveImportMapSpecifierSync('#lib/thing', pkgJson) ===
            path.join(dir, 'src', 'lib', 'thing.ts'),
          resolveImportMapSpecifierSync('#forms/Button', pkgJson) ===
            path.join(dir, 'src', 'lib', 'forms', 'Button.svelte'),
        ]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'exact, wildcard and parent-key import-map targets resolve (with .js→.ts)',
  },
  {
    fn: async () => {
      const dir = await makeFixture()
      try {
        const pkgJson = path.join(dir, 'package.json')
        return [
          resolveImportMapSpecifierSync('#forms', pkgJson),
          resolveImportMapSpecifierSync('#missing', pkgJson),
          resolveImportMapSpecifierSync('svelte', pkgJson),
          resolveImportMapSpecifierSync('#exact', path.join(dir, 'ghost.json')),
        ]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) =>
      typeof v[0] === 'string' &&
      (v[0] as string).endsWith(path.join('src', 'lib', 'forms')) &&
      v[1] === null &&
      v[2] === null &&
      v[3] === null,
    info: 'a directory target resolves to the directory itself (the loader handles the index); unknown/foreign/missing-spec cases return null',
  },
] satisfies Test[]

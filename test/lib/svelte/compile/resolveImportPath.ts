import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { resolveImportPath } from '#src/lib/svelte/compile/resolveAndCompileImport/resolve.js'

/**
 * Unit tests for the resolve phase of resolveAndCompileImport — the path
 * normalization the compile pipeline runs for every component import:
 * .js→.ts rewrites, .svelte→.svelte.js fallbacks, directory/barrel probing
 * and the $app/svelte/scoped early exits.
 */

const ctx = (dir: string, importPath: string) => ({
  importPath,
  sourceDir: dir,
  sourceFilePath: path.join(dir, 'app.ts'),
  importChain: [] as string[],
  code: undefined,
})

const outcomePath = (o: Awaited<ReturnType<typeof resolveImportPath>>): string | null =>
  'resolvedPath' in o ? o.resolvedPath : null

export default [
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        await fs.writeFile(path.join(dir, 'mod.ts'), 'export const x = 1\n')
        const o = await resolveImportPath(ctx(dir, './mod.js'))
        return outcomePath(o)?.endsWith(path.join('mod.ts'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'a .js specifier rewrites to the .ts file when only the .ts exists',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        await fs.writeFile(path.join(dir, 'X.svelte.js'), 'export default 1\n')
        const o = await resolveImportPath(ctx(dir, './X.svelte'))
        return outcomePath(o)?.endsWith('X.svelte.js')
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'a missing .svelte falls back to the .svelte.js module',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        await fs.mkdir(path.join(dir, 'comps'))
        await fs.writeFile(path.join(dir, 'comps', 'Widget.svelte'), '<p>hi</p>\n')
        const o = await resolveImportPath(ctx(dir, './comps/Widget'))
        return outcomePath(o)?.endsWith(path.join('comps', 'Widget.svelte'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'a directory specifier resolves to its .svelte sibling',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        await fs.mkdir(path.join(dir, 'dirIdx'))
        await fs.writeFile(path.join(dir, 'dirIdx', 'index.js'), 'export const z = 1\n')
        const o = await resolveImportPath(ctx(dir, './dirIdx'))
        return outcomePath(o)?.endsWith(path.join('dirIdx', 'index.js'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'a bare directory specifier resolves to its index.js',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        await fs.writeFile(path.join(dir, 'thing.svelte'), '<p>hi</p>\n')
        const o = await resolveImportPath(ctx(dir, './thing'))
        return outcomePath(o)?.endsWith('thing.svelte')
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'an extensionless specifier probes the .svelte candidate',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-rip-'))
      try {
        const o = await resolveImportPath(ctx(dir, './ghost'))
        // the resolve phase never fails on a missing relative path — it hands
        // the normalized (non-existent) path back and the LOAD phase raises
        // ERR_MODULE_NOT_FOUND; assert that contract instead of unresolved
        return outcomePath(o)?.endsWith('ghost')
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'a missing relative path is returned normalized; the load phase reports the error',
  },
  {
    fn: () => resolveImportPath(ctx(process.cwd(), '$app/state')),
    expect: (o: { early?: { url?: string | null } }) =>
      typeof o.early?.url === 'string' && o.early.url.includes('shims'),
    info: '$app imports exit early with the built-in shim URL',
  },
  {
    fn: () => resolveImportPath(ctx(process.cwd(), 'svelte')),
    expect: (o: { early?: { url?: string | null } }) =>
      typeof o.early?.url === 'string' && o.early.url.length > 0,
    info: 'the bare svelte import exits early with the client entry path',
  },
  {
    fn: () => resolveImportPath(ctx(process.cwd(), '@magic/types')),
    expect: (o: { early?: { skipProcessing?: boolean } }) => o.early?.skipProcessing === true,
    info: '@magic/* scoped imports are skipped (the loader handles them)',
  },
] satisfies Test[]

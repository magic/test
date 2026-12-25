import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import {
  findConfigFileSync,
  findProjectRootSync,
  resolveAliasSync,
  warmSyncAliases,
} from '#src/bin/lib/sync/syncAliases.js'

/** A project fixture with package.json + tsconfig paths + real target files. */
const makeFixture = async (): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-aliases-'))
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'alias-fixture', type: 'module' }),
  )
  await fs.mkdir(path.join(dir, 'src', 'lib'), { recursive: true })
  await fs.mkdir(path.join(dir, 'src', 'd', 'mod'), { recursive: true })
  await fs.writeFile(path.join(dir, 'src', 'lib', 'thing.ts'), 'export const x = 1\n')
  await fs.writeFile(path.join(dir, 'src', 'lib', 'exact.ts'), 'export const y = 2\n')
  await fs.writeFile(path.join(dir, 'src', 'd', 'mod', 'index.ts'), 'export const z = 3\n')
  await fs.writeFile(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: {
          '@lib/*': ['src/lib/*'],
          '@exact': ['src/lib/exact.ts'],
          '@d/*': ['src/d/*'],
        },
      },
    }),
  )
  return dir
}

export default [
  {
    fn: () => {
      // no vite config in this repo — the warm is a cheap no-op that must not throw
      warmSyncAliases()
      return true
    },
    expect: true,
    info: 'warmSyncAliases is a no-op without a vite config',
  },
  {
    fn: () => withFixture(async dir => [findProjectRootSync(path.join(dir, 'src', 'lib')), dir]),
    expect: (v: unknown[]) => v[0] === v[1],
    info: 'findProjectRootSync walks up to the package.json root',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-cfg-'))
      try {
        const none = findConfigFileSync(dir, ['vite.config.ts'])
        await fs.writeFile(path.join(dir, 'vite.config.ts'), 'export default {}\n')
        const found = findConfigFileSync(dir, ['vite.config.ts', 'vite.config.js'])
        return [none, found !== null && found.endsWith('vite.config.ts')]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v[0] === null && v[1] === true,
    info: 'findConfigFileSync: null without a config, the path with one',
  },
  {
    fn: () =>
      withFixture(async dir => {
        return resolveAliasSync('@lib/thing', path.join(dir, 'src', 'app.ts'))
      }),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('src', 'lib', 'thing.ts')),
    info: 'a wildcard tsconfig path resolves, trying extensions (.ts hit)',
  },
  {
    fn: () =>
      withFixture(async dir => {
        return resolveAliasSync('@exact', path.join(dir, 'src', 'app.ts'))
      }),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('src', 'lib', 'exact.ts')),
    info: 'a non-wildcard tsconfig path resolves on exact match',
  },
  {
    fn: () =>
      withFixture(async dir => {
        return resolveAliasSync('@d/mod', path.join(dir, 'src', 'app.ts'))
      }),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('src', 'd', 'mod', 'index.ts')),
    info: 'a resolved directory falls through to its index.ts',
  },
  {
    fn: () =>
      withFixture(async dir => {
        // the .js-suffix probe: the alias target says .js, the file on disk is .ts
        return resolveAliasSync('@lib/thing.js', path.join(dir, 'src', 'app.ts'))
      }),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('src', 'lib', 'thing.ts')),
    info: 'a .js import rewrites to the .ts file on disk',
  },
  {
    fn: () =>
      withFixture(async dir => {
        return resolveAliasSync('@lib/ghost', path.join(dir, 'src', 'app.ts'))
      }),
    expect: null,
    info: 'an alias whose target does not exist resolves to null',
  },
  {
    fn: () =>
      withFixture(async dir => {
        // non-shim mode skips bare imports entirely
        return resolveAliasSync('svelte', path.join(dir, 'src', 'app.ts'))
      }),
    expect: null,
    info: 'non-shim mode does not touch bare imports',
  },
  {
    fn: () =>
      withFixture(async dir => {
        // shim mode handles bare imports too (no alias matches → null, but the
        // bare-import gate is passed)
        return resolveAliasSync('svelte', path.join(dir, 'src', 'app.ts'), {
          includeShims: true,
        })
      }),
    expect: null,
    info: 'shim mode passes bare imports through the alias scan',
  },
  {
    fn: () =>
      withFixture(async dir => {
        // relative imports are only processed in shim mode's peer set — here
        // they skip the alias scan (no alias matches a relative path anyway)
        return resolveAliasSync('./local.ts', path.join(dir, 'src', 'app.ts'))
      }),
    expect: null,
    info: 'relative imports find no alias and resolve to null',
  },
] satisfies Test[]

/** Run fn inside a fresh alias fixture, cleaned up afterwards. */
async function withFixture(fn: (dir: string) => unknown): Promise<unknown> {
  const dir = await makeFixture()
  try {
    return await fn(dir)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

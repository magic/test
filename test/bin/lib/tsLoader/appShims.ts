import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import fs from '@magic/fs'

import { resolveAppEnvSubpathSync, resolveAppImportSync } from '#src/bin/lib/tsLoader/appShims.js'

/** A project fixture with a package.json + src/env.ts (defineEnvVars shape). */
const makeFixture = async (envSource: string | null): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-appshims-'))
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture' }))
  await fs.mkdir(path.join(dir, 'src'), { recursive: true })
  if (envSource !== null) {
    await fs.writeFile(path.join(dir, 'src', 'env.ts'), envSource)
  }
  return dir
}

const ENV_SOURCE = [
  "import { defineEnvVars } from '$app/env'",
  'export const env = defineEnvVars({',
  "  PUBLIC_TITLE: 'magic',",
  "  SECRET_KEY: { scope: 'server' },",
  '  PORT: 3000,',
  '})',
  '',
].join('\n')

export default [
  // resolveAppImportSync — the built-in $app shims
  {
    fn: () => resolveAppImportSync('$app/paths'),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('shims', '$app', 'paths.ts')),
    info: '$app/paths resolves to the built-in shim',
  },
  {
    fn: () => resolveAppImportSync('$app/state'),
    expect: (p: string | null) =>
      typeof p === 'string' && p.endsWith(path.join('shims', '$app', 'state.ts')),
    info: '$app/state resolves to the built-in shim',
  },
  {
    fn: () => resolveAppImportSync('$app/does-not-exist'),
    expect: null,
    info: 'unknown $app specifier resolves to null',
  },

  // resolveAppEnvSubpathSync — synthesized $app/env/private + /public
  {
    fn: async () => {
      const dir = await makeFixture(ENV_SOURCE)
      try {
        return resolveAppEnvSubpathSync('$app/env/public', path.join(dir, 'src', 'app.ts'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (url: string | null) =>
      typeof url === 'string' && url.startsWith('file://') && url.endsWith('public.mjs'),
    info: '$app/env/public synthesizes a module URL from src/env.ts',
  },
  {
    fn: async () => {
      const dir = await makeFixture(ENV_SOURCE)
      try {
        const url = resolveAppEnvSubpathSync('$app/env/private', path.join(dir, 'src', 'app.ts'))
        if (!url) {
          return 'no url'
        }
        const source = await fs.readFile(fileURLToPath(url), 'utf-8')
        return source
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (source: string) =>
      source.includes('export const SECRET_KEY = process.env.SECRET_KEY;') &&
      source.includes('export const PORT = process.env.PORT;') &&
      !source.includes('PUBLIC_TITLE'),
    info: 'the private module exports every non-PUBLIC_ var and no public one',
  },
  {
    fn: async () => {
      const dir = await makeFixture(ENV_SOURCE)
      try {
        const url = resolveAppEnvSubpathSync('$app/env/public', path.join(dir, 'src', 'app.ts'))
        if (!url) {
          return 'no url'
        }
        const source = await fs.readFile(fileURLToPath(url), 'utf-8')
        return source
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (source: string) =>
      source.includes('export const PUBLIC_TITLE = process.env.PUBLIC_TITLE;') &&
      !source.includes('SECRET_KEY') &&
      !source.includes('PORT'),
    info: 'the public module exports only PUBLIC_ vars',
  },
  {
    fn: async () => {
      const dir = await makeFixture(ENV_SOURCE)
      try {
        // same sourceDir twice — the second call hits the env-vars cache
        const a = resolveAppEnvSubpathSync('$app/env/public', path.join(dir, 'src', 'app.ts'))
        const b = resolveAppEnvSubpathSync('$app/env/public', path.join(dir, 'src', 'other.ts'))
        return a !== null && b !== null
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'repeat calls (cache hit) keep returning a module URL',
  },
  {
    fn: async () => {
      const dir = await makeFixture('export const x = 1\n')
      try {
        return resolveAppEnvSubpathSync('$app/env/public', path.join(dir, 'src', 'app.ts'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: null,
    info: 'an env file without defineEnvVars resolves to null',
  },
  {
    fn: async () => {
      const dir = await makeFixture(null)
      try {
        return resolveAppEnvSubpathSync('$app/env/private', path.join(dir, 'src', 'app.ts'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: null,
    info: 'a project without src/env.ts resolves to null',
  },
  {
    fn: async () => {
      const dir = await makeFixture(ENV_SOURCE)
      try {
        return resolveAppEnvSubpathSync('$app/paths', path.join(dir, 'src', 'app.ts'))
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: null,
    info: 'non-env subpaths are not touched by the env synthesizer',
  },
] satisfies Test[]

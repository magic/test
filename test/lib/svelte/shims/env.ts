import type { Test } from '#src/types.js'

import { spawn } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import fs from '@magic/fs'

/**
 * The $app/env shim reads the vite config at MODULE EVALUATION time (top-level
 * await) and caches the result — the values can't vary within a process. The
 * check therefore runs in a child process whose cwd is a fixture project with
 * a vite.config.ts, importing the built shim fresh.
 */

const runInChild = (code: string, cwd: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd })
    let out = ''
    child.stdout.on('data', d => (out += String(d)))
    child.stderr.on('data', d => (out += String(d)))
    child.on('error', reject)
    child.on('close', exit =>
      exit === 0 ? resolve(out) : reject(new Error('child exit ' + exit + ': ' + out)),
    )
  })

const makeFixture = async (configSource: string | null): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-envshim-'))
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'env-shim-fixture' }))
  if (configSource !== null) {
    await fs.writeFile(path.join(dir, 'vite.config.ts'), configSource)
  }
  return dir
}

// The shim import is an ABSOLUTE repo path (the child's cwd is the fixture —
// readKitBlock reads the config from there, but the module lives in the repo).
const SHIM_URL = pathToFileURL(path.join(process.cwd(), 'dist/lib/svelte/shims/$app/env.js')).href

const CHILD_PROBE = `
const shim = await import(${JSON.stringify(SHIM_URL)})
console.log(JSON.stringify({
  browser: shim.browser,
  dev: shim.dev,
  prod: shim.prod,
  building: shim.building,
  version: shim.version,
}))
`

export default [
  {
    fn: async () => {
      const dir = await makeFixture(
        "import { defineConfig } from 'vite'\nexport default defineConfig({\n  kit: {\n    dev: true,\n    building: false,\n    version: '1.2.3',\n  },\n})\n",
      )
      try {
        const out = await runInChild(CHILD_PROBE, dir)
        return JSON.parse(out.slice(out.lastIndexOf('{')).trim())
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.browser === true &&
      v.dev === true &&
      v.prod === false &&
      v.building === false &&
      v.version === '1.2.3',
    info: 'the shim reads dev/building/version from the vite config kit block',
  },
  {
    fn: async () => {
      const dir = await makeFixture(null)
      try {
        const out = await runInChild(CHILD_PROBE, dir)
        return JSON.parse(out.slice(out.lastIndexOf('{')).trim())
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.browser === true &&
      v.dev === true &&
      v.prod === false &&
      v.building === false &&
      v.version === '',
    info: 'without a vite config the shim falls back to its defaults (dev, not building)',
  },
] satisfies Test[]

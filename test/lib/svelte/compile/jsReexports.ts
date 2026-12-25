import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import {
  handleJsWithSvelteReexports,
  processJsReexport,
} from '#src/lib/svelte/compile/resolveSvelteOnlyExports/reexport.js'
import {
  resolveAppImport,
  resolveRelativeToUrl,
  withCompileTimeout,
} from '#src/lib/svelte/compile/resolveSvelteOnlyExports/state.js'

/**
 * Direct unit tests for the JS-barrel re-export rewriting
 * (handleJsWithSvelteReexports) — every specifier shape the walker handles:
 * batch/named .svelte re-exports, svelte-only package exports, relative .js
 * imports (with and without runes), $app shim imports, and the cycle guard.
 */

// A dedicated fixture root — the svelteOnlyExports suite owns
// node_modules/@magic-test-fixture and removes it wholesale in its afterAll.
// The scope directory MUST match the fixture package name (@magic-test-jsre/pkg)
// or Node's upward walk misses it and resolution falls back to the repo's own
// package.json.
const FIXTURE_ROOT = path.join(process.cwd(), 'node_modules', '@magic-test-jsre')
const PKG = path.join(FIXTURE_ROOT, 'pkg')
const CONSUMER = path.join(FIXTURE_ROOT, 'js-reexport-consumer')

const WIDGET_SOURCE = `<script>
  let { name = 'world' } = $props()
</script>
<p>hello {name}</p>
`

const beforeAll = async (): Promise<void> => {
  await fs.mkdir(PKG, { recursive: true })
  await fs.mkdir(CONSUMER, { recursive: true })
  await fs.writeFile(
    path.join(PKG, 'package.json'),
    JSON.stringify({
      name: '@magic-test-jsre/pkg',
      version: '1.0.0',
      type: 'module',
      exports: { '.': { svelte: './index.svelte' } },
    }),
  )
  await fs.writeFile(path.join(PKG, 'index.svelte'), WIDGET_SOURCE)
}

const afterAll = async (): Promise<void> => {
  await fs.rm(FIXTURE_ROOT, { recursive: true, force: true })
}

/** A scratch barrel dir under the consumer fixture (resolvable node_modules). */
const makeBarrel = async (name: string, code: string, deps: Record<string, string> = {}) => {
  const dir = path.join(CONSUMER, name)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'barrel.js'), code)
  for (const [dep, content] of Object.entries(deps)) {
    await fs.writeFile(path.join(dir, dep), content)
  }
  return path.join(dir, 'barrel.js')
}

export default {
  beforeAll,
  afterAll,
  tests: [
    {
      fn: async () => {
        const file = await makeBarrel('batch', "export * from './widget.svelte'\n", {
          'widget.svelte': WIDGET_SOURCE,
        })
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes('file://'), !result.includes("from './widget.svelte'")]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'export * from a .svelte file is rewritten to the compiled temp URL',
    },
    {
      fn: async () => {
        const file = await makeBarrel(
          'named',
          "export { default as Widget } from './widget.svelte'\n",
          { 'widget.svelte': WIDGET_SOURCE },
        )
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes('file://'), !result.includes("from './widget.svelte'")]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a named default re-export from .svelte is rewritten too',
    },
    {
      fn: async () => {
        const file = await makeBarrel('pkg', "export { Widget } from '@magic-test-jsre/pkg'\n")
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes('file://'), !result.includes("from '@magic-test-jsre/pkg'")]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a svelte-only package export is compiled and the specifier replaced',
    },
    {
      fn: async () => {
        const file = await makeBarrel(
          'rune-dep',
          "import { counter } from './dep.js'\nconsole.log(counter)\n",
          { 'dep.js': 'export let counter = $state(0)\n' },
        )
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes('file://'), result.includes('console.log(counter)')]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a relative .js import (rune-bearing) is rewritten to a processed temp URL',
    },
    {
      fn: async () => {
        const file = await makeBarrel(
          'plain-dep',
          "import { value } from './plain.js'\nconsole.log(value)\n",
          { 'plain.js': 'export const value = 1\n' },
        )
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [
          result.includes('file://'),
          !result.includes("from './plain.js'"),
          result.includes('console.log(value)'),
        ]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true && v[2] === true,
      info: 'a rune-free relative .js import is rewritten to its temp copy',
    },
    {
      fn: async () => {
        const file = await makeBarrel(
          'app-shim',
          "import { page } from '$app/state'\nconsole.log(page)\n",
        )
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes('file://'), result.includes('shims')]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: "a $app import is rewritten to the built-in shim's URL",
    },
    {
      fn: async () => {
        const file = await makeBarrel('cycle', 'export const a = 1\n')
        const code = 'SENTINEL'
        const visited = new Set([file])
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file), visited)
        return result
      },
      expect: 'SENTINEL',
      info: 'an already-visited file short-circuits (cycle guard)',
    },
    {
      fn: async () => {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-relurl-'))
        try {
          await fs.writeFile(path.join(dir, 'dep.js'), 'export const x = 1\n')
          await fs.mkdir(path.join(dir, 'sibling'))
          await fs.writeFile(path.join(dir, 'sibling.js'), 'export const y = 1\n')
          await fs.mkdir(path.join(dir, 'viaindex'))
          await fs.writeFile(path.join(dir, 'viaindex', 'index.js'), 'export const z = 1\n')
          return [
            (await resolveRelativeToUrl('./dep', dir))?.endsWith('dep.js'),
            (await resolveRelativeToUrl('./sibling', dir))?.endsWith('sibling.js'),
            (await resolveRelativeToUrl('./viaindex', dir))?.endsWith('index.js'),
            await resolveRelativeToUrl('./ghost', dir),
          ]
        } finally {
          await fs.rm(dir, { recursive: true, force: true })
        }
      },
      expect: (v: unknown[]) =>
        v[0] === true && v[1] === true && v[2] === true && v[3] === undefined,
      info: 'resolveRelativeToUrl probes extensions, sibling .js and index.js',
    },
    {
      fn: async () => {
        const shim = await resolveAppImport('$app/state')
        return typeof shim === 'string' && shim.includes('shims') && shim.endsWith('state.ts')
      },
      expect: true,
      info: 'resolveAppImport finds the $app/state shim',
    },
    {
      fn: async () => {
        const ok = await withCompileTimeout(Promise.resolve(42), 'fast')
        let threw = false
        try {
          await withCompileTimeout(Promise.reject(new Error('boom')), 'failing')
        } catch {
          threw = true
        }
        return [ok, threw]
      },
      expect: (v: unknown[]) => v[0] === 42 && v[1] === true,
      info: 'withCompileTimeout passes values through and propagates rejections',
    },
    // --- .js re-export targets (processJsReexport chains) ---
    {
      fn: async () => {
        const file = await makeBarrel('batch-js', "export * from './dep.js'\n", {
          'dep.js': 'export const value = 1\n',
        })
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [result.includes("export * from 'file://"), !result.includes("from './dep.js'")]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a batch (export *) re-export from a rune-free .js is rewritten to its temp URL',
    },
    {
      fn: async () => {
        const file = await makeBarrel('namespace-js', "export * as Dep from './dep.js'\n", {
          'dep.js': 'export const value = 1\n',
        })
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [
          result.includes("export * as Dep from 'file://"),
          !result.includes("from './dep.js'"),
        ]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a namespaced (export * as) re-export from .js keeps the namespace and swaps the URL',
    },
    {
      fn: async () => {
        const file = await makeBarrel('named-js', "export { value } from './dep.js'\n", {
          'dep.js': 'export const value = 1\n',
        })
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [
          result.includes("export { value } from 'file://"),
          !result.includes("from './dep.js'"),
        ]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a named re-export from .js is rewritten to its temp URL',
    },
    // --- svelte-only package IMPORT (the import-loop counterpart of the export case) ---
    {
      fn: async () => {
        const file = await makeBarrel(
          'pkg-import',
          "import { Widget } from '@magic-test-jsre/pkg'\nconsole.log(Widget)\n",
        )
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [
          result.includes("import { Widget } from 'file://"),
          !result.includes("from '@magic-test-jsre/pkg'"),
        ]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'an import from a svelte-only package is compiled and the specifier swapped',
    },
    // --- degraded compile: broken .svelte behind a batch re-export ---
    {
      fn: async () => {
        const file = await makeBarrel('broken', "export * from './broken.svelte'\n", {
          'broken.svelte': '<script>let = ;!!</script>\n',
        })
        const code = await fs.readFile(file, 'utf-8')
        const result = await handleJsWithSvelteReexports(code, file, path.dirname(file))
        return [
          result.includes('throw new Error'),
          result.includes('placeholder'),
          !result.includes("from './broken.svelte'"),
        ]
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true && v[2] === true,
      info: 'a failing .svelte compile emits the throwing placeholder instead of a silent {} stub',
    },
    // --- processJsReexport: the visited-set reuse branch ---
    {
      fn: async () => {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-jsreexport-'))
        try {
          const dep = path.join(dir, 'dep.js')
          await fs.writeFile(dep, 'export const value = 1\n')
          const visited = new Set<string>()
          const first = await processJsReexport(dep, undefined, visited)
          // second call with the same visited set: the file is IN it now, so
          // the already-written mirror URL is reused without re-writing
          const second = await processJsReexport(dep, undefined, visited)
          return [first, second, first === second]
        } finally {
          await fs.rm(dir, { recursive: true, force: true })
        }
      },
      expect: (v: unknown[]) =>
        v[2] === true && String(v[0]).startsWith('file://') && String(v[0]).endsWith('.mjs'),
      info: 'processJsReexport reuses the mirror URL for an already-visited file',
    },
  ] satisfies Test[],
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

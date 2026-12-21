import type { Test } from '#src/types.js'

import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { mount as svelteMount } from 'svelte'
import is from '@magic/types'

import { resolve } from '#src/bin/lib/tsLoader.js'
import { getCwd } from '#src/constants.js'

/**
 * P1 acceptance (.plans/COMPONENTS.md): unscoped packages whose exports map
 * declares ONLY the `svelte` condition (the whole unscoped Svelte-library
 * ecosystem, e.g. svelte-easy-crop) must resolve through the svelte-aware
 * compile path instead of dying with ERR_PACKAGE_PATH_NOT_EXPORTED.
 *
 * The fixtures are created in node_modules at run time (the plan's suggested
 * fixture location) and removed again in afterAll.
 */

const FIXTURE_ROOT = path.join(getCwd(), 'node_modules', '@magic-test-fixture')
const SVELTE_ONLY = path.join(FIXTURE_ROOT, 'svelte-only-exports')
const SVELTE_AND_IMPORT = path.join(FIXTURE_ROOT, 'svelte-and-import')

const COMPONENT_SOURCE = `<script>
  let { name = 'world' } = $props()
</script>
<p>hello {name}</p>
`

const beforeAll = async (): Promise<void> => {
  await mkdir(SVELTE_ONLY, { recursive: true })
  await writeFile(
    path.join(SVELTE_ONLY, 'package.json'),
    JSON.stringify(
      {
        name: '@magic-test-fixture/svelte-only-exports',
        version: '1.0.0',
        type: 'module',
        exports: {
          '.': {
            types: './index.d.ts',
            svelte: './index.svelte',
          },
        },
      },
      null,
      2,
    ),
  )
  await writeFile(path.join(SVELTE_ONLY, 'index.svelte'), COMPONENT_SOURCE)

  await mkdir(SVELTE_AND_IMPORT, { recursive: true })
  await writeFile(
    path.join(SVELTE_AND_IMPORT, 'package.json'),
    JSON.stringify(
      {
        name: '@magic-test-fixture/svelte-and-import',
        version: '1.0.0',
        type: 'module',
        exports: {
          '.': {
            types: './index.d.ts',
            import: './index.js',
            svelte: './index.svelte',
          },
        },
      },
      null,
      2,
    ),
  )
  await writeFile(path.join(SVELTE_AND_IMPORT, 'index.js'), "export default 'plain-js'\n")
  await writeFile(path.join(SVELTE_AND_IMPORT, 'index.svelte'), COMPONENT_SOURCE)
}

const afterAll = async (): Promise<void> => {
  await rm(FIXTURE_ROOT, { recursive: true, force: true })
}

// A nextResolve stub that throws: if the loader short-circuits a specifier,
// the stub is never reached; if it falls through, the sentinel proves it.
const SENTINEL = 'fell-through-to-node'
const nextResolveStub = async (): Promise<{ url: string }> => {
  throw new Error(SENTINEL)
}

const PARENT_URL = pathToFileURL(path.join(getCwd(), 'test', 'parent.js')).href

const tests: Test[] = [
  {
    fn: async () => {
      const result = await resolve(
        '@magic-test-fixture/svelte-only-exports',
        { parentURL: PARENT_URL },
        nextResolveStub as never,
      )
      return {
        shortCircuit: result?.shortCircuit === true,
        url: result?.url ?? '',
      }
    },
    expect: (v: { shortCircuit: boolean; url: string }) =>
      v.shortCircuit === true && v.url.startsWith('file://') && v.url.endsWith('.js'),
    info: 'unscoped svelte-only package resolves through compileSvelteFile (shortCircuit, compiled .js url)',
  },
  {
    fn: async () => {
      try {
        await resolve(
          '@magic-test-fixture/svelte-and-import',
          { parentURL: PARENT_URL },
          nextResolveStub as never,
        )
        return 'shortCircuit'
      } catch (e) {
        return is.instance(e, Error) ? e.message : String(e)
      }
    },
    expect: SENTINEL,
    info: 'package with BOTH svelte and import conditions keeps normal resolution (no hijack)',
  },
  {
    fn: async () => {
      const spec = '@magic-test-fixture/svelte-only-exports'
      const mod = (await import(spec)) as { default?: unknown }
      return is.fn(mod.default)
    },
    expect: true,
    info: 'a test can import a component from an unscoped svelte-only package (the consumer blocker)',
  },
  {
    fn: async () => {
      const spec = '@magic-test-fixture/svelte-only-exports'
      const mod = (await import(spec)) as { default?: unknown }
      const target = document.createElement('div')
      document.body.appendChild(target)
      // svelte's own mount — the same mechanism the runner's `component:`
      // pipeline uses (a direct Component(anchor, props) call lacks the
      // component-context setup svelte 5 requires).
      svelteMount(mod.default as Parameters<typeof svelteMount>[0], {
        target,
        props: { name: 'magic' },
      })
      const html = target.innerHTML
      target.remove()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('hello magic'),
    info: 'the imported component renders (mount-equivalent)',
  },
  {
    fn: async () => {
      const spec = '@magic-test-fixture/svelte-and-import'
      const mod = (await import(spec)) as { default?: unknown }
      return mod.default
    },
    expect: 'plain-js',
    info: 'runtime import of a svelte+import package yields the JS entry, not the compiled component',
  },
]

export default {
  beforeAll,
  afterAll,
  tests,
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

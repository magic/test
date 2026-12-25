import type { ResolveHookContext } from 'node:module'
import type { Test } from '#src/types.js'

import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { mount as svelteMount } from 'svelte'
import fs from '@magic/fs'
import is from '@magic/types'

import { resolve } from '#src/bin/lib/tsLoader.js'
import { getCwd } from '#src/constants.js'
import { compileSvelteWithWrite } from '#src/lib/svelte/compile/compileSvelteWithWrite.js'
import { resolveComponentSpecifier } from '#src/lib/svelte/compile/resolveComponentSpecifier.js'
import { mount } from '#src/svelte.js'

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
// Unscoped fixtures: the compile pipeline (processImports) must keep the
// bare import instead of stubbing it — the svelte-easy-crop regression.
const UNSCOPED_SVELTE_ONLY = path.join(getCwd(), 'node_modules', 'svelte-only-exports-fixture')
// The svelte-easy-crop shape: svelte condition -> JS barrel that imports a
// raw .svelte file.
const UNSCOPED_BARREL = path.join(getCwd(), 'node_modules', 'svelte-only-barrel-fixture')
const CONSUMER_DIR = path.join(FIXTURE_ROOT, 'consumer')

const COMPONENT_SOURCE = `<script>
  let { name = 'world' } = $props()
</script>
<p>hello {name}</p>
`

const beforeAll = async (): Promise<void> => {
  await fs.mkdir(SVELTE_ONLY, { recursive: true })
  await fs.writeFile(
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
          './widget': './widget.svelte',
        },
      },
      null,
      2,
    ),
  )
  await fs.writeFile(path.join(SVELTE_ONLY, 'index.svelte'), COMPONENT_SOURCE)
  await fs.writeFile(
    path.join(SVELTE_ONLY, 'widget.svelte'),
    `<script>\n  let { label = 'widget' } = $props()\n</script>\n<span>{label}</span>\n`,
  )

  await fs.mkdir(SVELTE_AND_IMPORT, { recursive: true })
  await fs.writeFile(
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
  await fs.writeFile(path.join(SVELTE_AND_IMPORT, 'index.js'), "export default 'plain-js'\n")
  await fs.writeFile(path.join(SVELTE_AND_IMPORT, 'index.svelte'), COMPONENT_SOURCE)

  // Unscoped svelte-only package (svelte condition -> raw .svelte file)
  await fs.mkdir(UNSCOPED_SVELTE_ONLY, { recursive: true })
  await fs.writeFile(
    path.join(UNSCOPED_SVELTE_ONLY, 'package.json'),
    JSON.stringify(
      {
        name: 'svelte-only-exports-fixture',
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
  await fs.writeFile(path.join(UNSCOPED_SVELTE_ONLY, 'index.svelte'), COMPONENT_SOURCE)

  // Unscoped svelte-only package in the svelte-easy-crop shape:
  // svelte condition -> JS barrel importing a raw .svelte file
  await fs.mkdir(UNSCOPED_BARREL, { recursive: true })
  await fs.writeFile(
    path.join(UNSCOPED_BARREL, 'package.json'),
    JSON.stringify(
      {
        name: 'svelte-only-barrel-fixture',
        version: '1.0.0',
        type: 'module',
        exports: {
          '.': {
            types: './index.d.ts',
            svelte: './index.js',
          },
        },
      },
      null,
      2,
    ),
  )
  await fs.writeFile(
    path.join(UNSCOPED_BARREL, 'index.js'),
    "import Widget from './Widget.svelte'\nexport default Widget\n",
  )
  await fs.writeFile(path.join(UNSCOPED_BARREL, 'Widget.svelte'), COMPONENT_SOURCE)

  // Consumer components importing the svelte-only packages by bare specifier
  const consumer = (specifier: string): string =>
    `<script>\n  import Widget from '${specifier}'\n</script>\n<div><Widget name="dep" /></div>\n`
  await fs.mkdir(CONSUMER_DIR, { recursive: true })
  await fs.writeFile(
    path.join(CONSUMER_DIR, 'ConsumerUnscoped.svelte'),
    consumer('svelte-only-exports-fixture'),
  )
  await fs.writeFile(
    path.join(CONSUMER_DIR, 'ConsumerBarrel.svelte'),
    consumer('svelte-only-barrel-fixture'),
  )
  await fs.writeFile(
    path.join(CONSUMER_DIR, 'ConsumerScoped.svelte'),
    consumer('@magic-test-fixture/svelte-only-exports'),
  )
}

const afterAll = async (): Promise<void> => {
  await fs.rm(FIXTURE_ROOT, { recursive: true, force: true })
  await fs.rm(UNSCOPED_SVELTE_ONLY, { recursive: true, force: true })
  await fs.rm(UNSCOPED_BARREL, { recursive: true, force: true })
}

// A nextResolve stub that throws: if the loader short-circuits a specifier,
// the stub is never reached; if it falls through, the sentinel proves it.
const SENTINEL = 'fell-through-to-node'
const nextResolveStub = async (): Promise<{ url: string }> => {
  throw new Error(SENTINEL)
}

const PARENT_URL = pathToFileURL(path.join(getCwd(), 'test', 'parent.js')).href

// Node passes a full ResolveHookContext to real resolve hooks; the probes only
// exercise parentURL, the remaining fields carry their ESM defaults.
const RESOLVE_CONTEXT: ResolveHookContext = {
  parentURL: PARENT_URL,
  conditions: ['node', 'import'],
  importAttributes: {},
}

const tests: Test[] = [
  {
    fn: async () => {
      const result = await resolve(
        '@magic-test-fixture/svelte-only-exports',
        RESOLVE_CONTEXT,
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
          RESOLVE_CONTEXT,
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
  // ---- mount() accepts bare package specifiers (P1 follow-up) -------------------
  {
    fn: async () => {
      const root = await resolveComponentSpecifier('@magic-test-fixture/svelte-only-exports')
      const sub = await resolveComponentSpecifier('@magic-test-fixture/svelte-only-exports/widget')
      return {
        rootIsSvelte: is.string(root) && root.endsWith('index.svelte'),
        rootAbsolute: is.string(root) && root.startsWith('/'),
        subIsSvelte: is.string(sub) && sub.endsWith('widget.svelte'),
      }
    },
    expect: (v: { rootIsSvelte: boolean; rootAbsolute: boolean; subIsSvelte: boolean }) =>
      v.rootIsSvelte && v.rootAbsolute && v.subIsSvelte,
    info: 'resolveComponentSpecifier maps root and subpath bare specifiers to the package .svelte files',
  },
  {
    fn: async () => {
      const [rel, absent, jsPkg] = await Promise.all([
        resolveComponentSpecifier('./relative.svelte'),
        resolveComponentSpecifier('@magic-test-fixture/definitely-not-installed-xyz'),
        resolveComponentSpecifier('@magic-test-fixture/svelte-and-import'),
      ])
      return { rel, absent, jsPkg }
    },
    expect: (v: { rel: unknown; absent: unknown; jsPkg: unknown }) =>
      v.rel === null && v.absent === null && v.jsPkg === null,
    info: 'path-shaped, uninstalled, and non-.svelte specifiers resolve to null (callers keep path semantics)',
  },
  {
    fn: async () => {
      const result = await mount('@magic-test-fixture/svelte-only-exports', {
        props: { name: 'magic' },
      })
      const html = result.target.innerHTML
      await result.unmount()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('hello magic'),
    info: 'mount() mounts a component from an unscoped svelte-only package by bare specifier',
  },
  {
    fn: async () => {
      const result = await mount('@magic-test-fixture/svelte-only-exports/widget', {
        props: { label: 'sub' },
      })
      const html = result.target.innerHTML
      await result.unmount()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('sub'),
    info: 'mount() resolves subpath bare specifiers (exports "./widget") to the package component',
  },
  // ---- compile pipeline: svelte-only package imports are kept, never stubbed ----
  // Regression (systemkollektiv/components ImageInput + svelte-easy-crop):
  // processImports used to replace these imports with `const Widget = {}`,
  // so every test rendering the imported component failed with a TypeError.
  // The runtime loader resolves svelte-only packages instead.
  {
    fn: async () => {
      const result = await compileSvelteWithWrite(
        path.join(CONSUMER_DIR, 'ConsumerUnscoped.svelte'),
      )
      const code = result.importUrl
        ? await fs.readFile(fileURLToPath(result.importUrl), 'utf-8')
        : (result.js ?? '')
      return {
        keepsImport: code.includes('svelte-only-exports-fixture'),
        noStub: !/const\s+Widget\s*=\s*\{\s*\}/.test(code),
      }
    },
    expect: (v: { keepsImport: boolean; noStub: boolean }) => v.keepsImport && v.noStub,
    info: 'the compile pipeline keeps a bare svelte-only package import instead of stubbing it',
  },
  {
    fn: async () => {
      const result = await mount(path.join(CONSUMER_DIR, 'ConsumerUnscoped.svelte'), {
        props: {},
      })
      const html = result.target.innerHTML
      await result.unmount()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('hello dep'),
    info: 'a component importing an unscoped svelte-only package mounts and renders the dependency',
  },
  {
    fn: async () => {
      const result = await mount(path.join(CONSUMER_DIR, 'ConsumerBarrel.svelte'), {
        props: {},
      })
      const html = result.target.innerHTML
      await result.unmount()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('hello dep'),
    info: 'the svelte-easy-crop shape (svelte condition -> JS barrel -> .svelte) mounts and renders',
  },
  {
    fn: async () => {
      const result = await mount(path.join(CONSUMER_DIR, 'ConsumerScoped.svelte'), {
        props: {},
      })
      const html = result.target.innerHTML
      await result.unmount()
      return html
    },
    expect: (v: unknown) => is.string(v) && (v as string).includes('hello dep'),
    info: 'a component importing a scoped svelte-only package mounts and renders the dependency',
  },
]

export default {
  beforeAll,
  afterAll,
  tests,
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

import type { ResolveCtx } from '#src/lib/svelte/compile/resolveAndCompileImport/resolve.js'
import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { compileResolvedImport } from '#src/lib/svelte/compile/resolveAndCompileImport/compile.js'

/**
 * Unit tests for the compile phase of the import resolver
 * (resolveAndCompileImport/compile.ts) — the downstream strategies in
 * isolation: CSS/asset classification, the non-svelte file:// passthroughs,
 * the circular-import guards, and the full svelte compile (with the
 * import-cache hit on the second call).
 *
 * The barrel and persistent/disk cache-hit branches are covered by the
 * compileBarrel and persistentCacheManifest suites — the fixtures here use
 * per-run temp dirs so the process-level import cache cannot collide.
 */

const WIDGET_SOURCE = `<script>
  let { name = 'world' } = $props()
</script>
<p>hello {name}</p>
`

let base: string

const ctx = (over: Partial<ResolveCtx> & { importPath: string }): ResolveCtx => ({
  importPath: over.importPath,
  sourceDir: over.sourceDir ?? base,
  sourceFilePath: over.sourceFilePath ?? path.join(base, 'caller.ts'),
  importChain: over.importChain ?? [],
  code: over.code,
})

export default {
  beforeAll: async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-rtc-compile-'))
    fs.writeFileSync(path.join(base, 'Widget.svelte'), WIDGET_SOURCE)
    fs.writeFileSync(path.join(base, 'plain.js'), 'export const value = 1\n')
    fs.writeFileSync(path.join(base, 'icon.svg'), '<svg></svg>')
  },
  afterAll: async () => {
    fs.rmSync(base, { recursive: true, force: true })
  },
  tests: [
    {
      fn: () =>
        compileResolvedImport(ctx({ importPath: './style.css' }), path.join(base, 'style.css')),
      expect: (v: { removeImport: boolean; url: null }) =>
        v.removeImport === true && v.url === null,
      info: 'a CSS import is dropped (removeImport, no url)',
    },
    {
      fn: () =>
        compileResolvedImport(ctx({ importPath: './icon.svg' }), path.join(base, 'icon.svg')),
      expect: (v: { assetUrl: string; url: null }) =>
        v.assetUrl.startsWith('file://') && v.assetUrl.endsWith('icon.svg') && v.url === null,
      info: 'a binary asset import becomes an assetUrl (bundler url semantics)',
    },
    {
      fn: () =>
        compileResolvedImport(ctx({ importPath: './plain.js' }), path.join(base, 'plain.js')),
      expect: (v: { js: string; url: string }) =>
        v.js === '' && v.url.startsWith('file://') && !v.url.includes('.magic-test-cache'),
      info: 'a non-svelte file resolves to an ABSOLUTE file:// url (no temp passthrough)',
    },
    {
      fn: () =>
        compileResolvedImport(
          ctx({ importPath: './ghost.svelte' }),
          path.join(base, 'ghost.svelte'),
        ),
      expect: (v: { js: string; url: string }) => v.js === '' && v.url.startsWith('file://'),
      info: 'a missing .svelte passes through as a file:// url (no compile attempt)',
    },
    {
      fn: () => {
        const widget = path.join(base, 'Widget.svelte')
        // circular: the file imports ITSELF
        return compileResolvedImport(
          ctx({ importPath: './Widget.svelte', sourceFilePath: widget }),
          widget,
        )
      },
      expect: (v: { js: string; url: string }) => v.js === '' && v.url.startsWith('file://'),
      info: 'a self-referencing import is circular — file:// passthrough, no compile',
    },
    {
      fn: () => {
        const widget = path.join(base, 'Widget.svelte')
        // circular through the import chain (an ancestor is mid-processing)
        return compileResolvedImport(
          ctx({ importPath: './Widget.svelte', importChain: [widget] }),
          widget,
        )
      },
      expect: (v: { js: string; url: string }) => v.js === '' && v.url.startsWith('file://'),
      info: 'an import already in the chain is circular — file:// passthrough',
    },
    {
      fn: async () => {
        const widget = path.join(base, 'Widget.svelte')
        const first = await compileResolvedImport(ctx({ importPath: './Widget.svelte' }), widget)
        // the second call hits the in-process import cache (same mtime/size,
        // artifact still on disk) — identical result, no recompile
        const second = await compileResolvedImport(ctx({ importPath: './Widget.svelte' }), widget)
        return {
          compiled: first.js.length > 0,
          relative: !first.url?.startsWith('/') && !first.url?.startsWith('file://'),
          stable: first.js === second.js && first.url === second.url,
        }
      },
      expect: (v: { compiled: boolean; relative: boolean; stable: boolean }) =>
        v.compiled === true && v.relative === true && v.stable === true,
      info: 'a .svelte import compiles to a relative temp url; the repeat call is a cache hit',
    },
  ],
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

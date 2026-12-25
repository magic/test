import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import {
  resolveImportPath,
  type ResolveCtx,
} from '#src/lib/svelte/compile/resolveAndCompileImport/resolve.js'

/**
 * Unit tests for the resolve phase of the import resolver
 * (resolveAndCompileImport/resolve.ts) — each classifier branch in
 * isolation: # import-map, $app shims, the svelte client, scoped/bare
 * packages, unresolvable vite aliases, and the relative-path normalization
 * chain (extension candidates, .js→.ts, .svelte→.svelte.js, directory
 * index, the node_modules dist/ fallback).
 *
 * Fixture dirs are per-run (mkdtemp) because the resolver memoizes resolved
 * paths per (specifier, sourceDir) for the process lifetime.
 */

const FIXTURE_ROOT = path.join(process.cwd(), 'node_modules', '@magic-test-rtc')
// package resolution walks up from sourceDir — the tmp fixture root has no
// node_modules above it, so package cases resolve from a real repo dir
const REPO_DIR = path.join(process.cwd(), 'test', 'lib')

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
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-rtc-resolve-'))
    // plain file, extension-less import
    fs.writeFileSync(path.join(base, 'foo.js'), 'export const foo = 1\n')
    // .ts sibling for the .js→.ts swap
    fs.writeFileSync(path.join(base, 'typed.ts'), 'export const typed = 1\n')
    // compiled-svelte sibling for the .svelte→.svelte.js fallback
    fs.writeFileSync(path.join(base, 'Bar.svelte.js'), 'export default {}\n')
    // directory with an index
    fs.mkdirSync(path.join(base, 'mydir'))
    fs.writeFileSync(path.join(base, 'mydir', 'index.js'), 'export const idx = 1\n')
    // node_modules dist/ fallback fixture:
    //   consumer imports ../pkg/lib/y.js (missing) → pkg/dist/lib/y.js exists
    const consumer = path.join(FIXTURE_ROOT, 'consumer')
    const pkgDist = path.join(FIXTURE_ROOT, 'pkg', 'dist', 'lib')
    fs.mkdirSync(consumer, { recursive: true })
    fs.mkdirSync(pkgDist, { recursive: true })
    fs.writeFileSync(path.join(pkgDist, 'y.js'), 'export const y = 1\n')
  },
  afterAll: async () => {
    fs.rmSync(base, { recursive: true, force: true })
    fs.rmSync(FIXTURE_ROOT, { recursive: true, force: true })
  },
  tests: [
    {
      fn: () => resolveImportPath(ctx({ importPath: '$app/state' })),
      expect: (v: { early?: { url: string | null } }) =>
        v.early !== undefined &&
        typeof v.early.url === 'string' &&
        v.early.url.includes('shims') &&
        v.early.url.endsWith('state.ts'),
      info: '$app imports resolve to the built-in shim (early result)',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: 'svelte' })),
      expect: (v: { early?: { url: string | null } }) =>
        v.early !== undefined &&
        typeof v.early.url === 'string' &&
        !v.early.url.startsWith('/') &&
        v.early.url.includes('index-client'),
      info: 'the bare svelte import resolves to the client entry via a relative URL',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: '@magic/fs' })),
      expect: (v: { early?: { url: null; skipProcessing: boolean } }) =>
        v.early !== undefined && v.early.skipProcessing === true && v.early.url === null,
      info: '@magic/* scoped imports skip processing (early, url null)',
    },
    {
      // NOTE: unlike the bare branch, the scoped branch NEVER returns a
      // resolved URL — a resolvable non-svelte-only scoped package still
      // ends in skipProcessing (the svelte-only/on-demand probes run, then
      // the branch falls through). Pinning that asymmetry.
      fn: () => resolveImportPath(ctx({ importPath: '@napi-rs/canvas', sourceDir: REPO_DIR })),
      expect: (v: { early?: { url: null; skipProcessing: boolean } }) =>
        v.early !== undefined && v.early.skipProcessing === true && v.early.url === null,
      info: 'a resolvable scoped package still skips processing (the scoped branch has no url return)',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: '@nope/definitely-missing' })),
      expect: (v: { early?: { url: null; skipProcessing: boolean } }) =>
        v.early !== undefined && v.early.skipProcessing === true && v.early.url === null,
      info: 'an unresolvable scoped package skips processing',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: 'typescript', sourceDir: REPO_DIR })),
      expect: (v: { early?: { url: string | null; skipProcessing?: boolean } }) =>
        v.early !== undefined &&
        typeof v.early.url === 'string' &&
        !v.early.url.startsWith('/') &&
        v.early.skipProcessing !== true,
      info: 'a resolvable bare package (typescript) becomes a relative URL to its entry',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: '$lib/thing' })),
      expect: (v: { early?: { url: null; skipProcessing: boolean } }) =>
        v.early !== undefined && v.early.skipProcessing === true && v.early.url === null,
      info: 'a vite alias with no config in this repo skips processing',
    },
    {
      fn: () =>
        // the import-map walk starts from the SOURCE file — it must live in
        // the repo (the tmp fixture root has no package.json above it)
        resolveImportPath(
          ctx({
            importPath: '#src/types.js',
            sourceFilePath: path.join(process.cwd(), 'test', 'lib', 'caller.ts'),
          }),
        ),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' && v.resolvedPath.endsWith(path.join('src', 'types.ts')),
      info: 'a #-prefixed import resolves via the package import map (and the .js→.ts swap)',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: './foo' })),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' && v.resolvedPath.endsWith(path.join('foo.js')),
      info: 'an extension-less relative import picks the .js candidate',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: './typed.js' })),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' && v.resolvedPath.endsWith(path.join('typed.ts')),
      info: 'a .js import swaps to the .ts sibling when it exists',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: './Bar.svelte' })),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' &&
        v.resolvedPath.endsWith('Bar.svelte.js') &&
        !v.resolvedPath.endsWith('.svelte'),
      info: 'a missing .svelte falls back to the compiled .svelte.js sibling',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: './mydir' })),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' &&
        v.resolvedPath.endsWith(path.join('mydir', 'index.js')),
      info: 'a directory import resolves to its index.js',
    },
    {
      fn: () => resolveImportPath(ctx({ importPath: './ghost' })),
      expect: (v: { resolvedPath?: string; unresolved?: boolean }) =>
        v.unresolved !== true &&
        typeof v.resolvedPath === 'string' &&
        v.resolvedPath.endsWith(path.join('ghost')),
      info: 'a missing relative import still returns the resolved (non-existing) path',
    },
    {
      fn: () =>
        resolveImportPath(
          ctx({
            importPath: '../pkg/lib/y.js',
            sourceDir: path.join(FIXTURE_ROOT, 'consumer'),
            sourceFilePath: path.join(FIXTURE_ROOT, 'consumer', 'caller.ts'),
          }),
        ),
      expect: (v: { resolvedPath?: string }) =>
        typeof v.resolvedPath === 'string' &&
        v.resolvedPath.endsWith(path.join('pkg', 'dist', 'lib', 'y.js')),
      info: 'a missing node_modules target falls back to the package dist/ prefix',
    },
    {
      fn: async () => {
        // the per-(specifier, sourceDir) memo: the second call returns the
        // identical result without re-probing
        const first = await resolveImportPath(ctx({ importPath: './foo' }))
        const second = await resolveImportPath(ctx({ importPath: './foo' }))
        return JSON.stringify(first) === JSON.stringify(second)
      },
      expect: true,
      info: 'the resolve memo returns the identical outcome for a repeat specifier',
    },
  ],
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

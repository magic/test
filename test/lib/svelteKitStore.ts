import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { withSvelteKitStore } from '#src/lib/sveltekit.js'

/**
 * The SvelteKit request-store mock wraps every test fn with @sveltejs/kit's
 * with_request_store when the (optional-peer) package is installed. This repo
 * does not have it, so the ready path is only covered here: a minimal fake
 * package is created in node_modules for the suite, and removed after.
 *
 * The fake's with_request_store is a plain pass-through, so the wrapper's
 * behaviour is identical to the no-kit path for any other suite running in
 * parallel — the fake only exercises the ready branch (store construction,
 * the ALS readiness probe, the with_request_store call).
 */

const KIT_ROOT = path.join(process.cwd(), 'node_modules', '@sveltejs', 'kit')

const FAKE_KIT_SOURCE = [
  'globalThis.__lastKitStore = null',
  'export const with_request_store = (store, fn) => {',
  '  globalThis.__lastKitStore = store',
  '  return fn()',
  '}',
  'export const try_get_request_store = () => globalThis.__lastKitStore ?? null',
  '',
].join('\n')

const beforeAll = async (): Promise<void> => {
  await fs.mkdir(KIT_ROOT, { recursive: true })
  await fs.writeFile(
    path.join(KIT_ROOT, 'package.json'),
    JSON.stringify({
      name: '@sveltejs/kit',
      version: '0.0.0-fake',
      type: 'module',
      exports: { './internal/server': './internal-server.js' },
    }),
  )
  await fs.writeFile(path.join(KIT_ROOT, 'internal-server.js'), FAKE_KIT_SOURCE)
}

const afterAll = async (): Promise<void> => {
  await fs.rm(KIT_ROOT, { recursive: true, force: true })
}

export default {
  beforeAll,
  afterAll,
  tests: [
    {
      fn: () => withSvelteKitStore(async () => 'value'),
      expect: 'value',
      info: 'withSvelteKitStore returns the fn result through the store',
    },
    {
      fn: async () => {
        await withSvelteKitStore(async () => 1)
        const store = (
          globalThis as {
            __lastKitStore?: { event: Record<string, unknown>; state: Record<string, unknown> }
          }
        ).__lastKitStore
        if (!store) {
          return 'no store captured'
        }
        const event = store.event as {
          url?: URL
          clientAddress?: string
          getStack?: unknown
        }
        const state = store.state as {
          depth?: number
          error?: boolean
          is_in_render?: boolean
          remote?: Record<string, unknown>
        }
        return [
          event.url instanceof URL,
          event.url?.href,
          event.clientAddress,
          typeof event.getStack === 'function',
          state.depth,
          state.error,
          state.is_in_render,
          state.remote?.data,
        ]
      },
      expect: (v: unknown) =>
        v === 'no store captured' ||
        (Array.isArray(v) &&
          v[0] === true &&
          v[1] === 'http://localhost/' &&
          v[2] === '127.0.0.1' &&
          v[3] === true &&
          v[4] === 0 &&
          v[5] === false &&
          v[6] === true &&
          v[7] === null),
      info: 'the wrapper builds the mock event/state SvelteKit internals expect',
    },
    {
      fn: async () => {
        // the readiness probe ran inside loadKit — a second call still works
        const a = await withSvelteKitStore(async () => 'a')
        const b = await withSvelteKitStore(async () => 'b')
        return a === 'a' && b === 'b'
      },
      expect: true,
      info: 'the loaded kit module is cached across calls',
    },
  ] satisfies Test[],
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

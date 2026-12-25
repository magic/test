import type { Test } from '#src/types.js'

import { spawn } from 'node:child_process'
import path from 'node:path'

import fs from '@magic/fs'

/**
 * The SvelteKit request-store mock wraps every test fn with @sveltejs/kit's
 * with_request_store when the (optional-peer) package is installed. This repo
 * does not have it, so the ready path is only covered here.
 *
 * The check runs in a CHILD PROCESS: loadKit() caches its resolution in a
 * module-level `kitReady` promise, and runTestCore calls withSvelteKitStore
 * for EVERY test — so in the parent's workers the first test of the process
 * resolves kitReady (to null here) long before any suite-level beforeAll can
 * install the fake. The child writes the fake kit BEFORE importing
 * sveltekit.js, so its first loadKit deterministically sees it.
 *
 * The fake's with_request_store is a plain pass-through (it records the store
 * and calls fn), so the wrapper's behaviour is identical to the no-kit path.
 */

const KIT_ROOT = path.join(process.cwd(), 'node_modules', '@sveltejs', 'kit')

const runInChild = (code: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      cwd: process.cwd(),
    })
    let out = ''
    child.stdout.on('data', d => (out += String(d)))
    child.stderr.on('data', d => (out += String(d)))
    child.on('error', reject)
    child.on('close', exit =>
      exit === 0 ? resolve(out) : reject(new Error('child exit ' + exit + ': ' + out)),
    )
  })

/** Child script: install the fake kit, import sveltekit.js, exercise the store. */
const childScript = `
  const fs = await import('node:fs')
  const path = await import('node:path')
  const cwd = process.cwd()
  const kitRoot = path.join(cwd, 'node_modules', '@sveltejs', 'kit')
  fs.mkdirSync(kitRoot, { recursive: true })
  fs.writeFileSync(
    path.join(kitRoot, 'package.json'),
    JSON.stringify({
      name: '@sveltejs/kit',
      version: '0.0.0-fake',
      type: 'module',
      exports: { './internal/server': './internal-server.js' },
    }),
  )
  fs.writeFileSync(
    path.join(kitRoot, 'internal-server.js'),
    [
      'globalThis.__lastKitStore = null',
      'export const with_request_store = (store, fn) => {',
      '  globalThis.__lastKitStore = store',
      '  return fn()',
      '}',
      'export const try_get_request_store = () => globalThis.__lastKitStore ?? null',
    ].join('\\n'),
  )
  const { withSvelteKitStore } = await import(path.join(cwd, 'dist/lib/sveltekit.js'))
  const value = await withSvelteKitStore(async () => 'value')
  const second = await withSvelteKitStore(async () => 1)
  const store = globalThis.__lastKitStore
  const event = store.event
  const state = store.state
  console.log(
    JSON.stringify({
      value,
      second,
      urlHref: event.url instanceof URL ? event.url.href : String(event.url),
      clientAddress: event.clientAddress,
      getStack: typeof event.getStack,
      depth: state.depth,
      error: state.error,
      isInRender: state.is_in_render,
      remoteData: state.remote.data,
    }),
  )
`

export default [
  {
    fn: async () => {
      try {
        const out = await runInChild(childScript)
        return JSON.parse(out.slice(out.lastIndexOf('{')).trim())
      } finally {
        await fs.rm(KIT_ROOT, { recursive: true, force: true })
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.value === 'value' &&
      v.second === 1 &&
      v.urlHref === 'http://localhost/' &&
      v.clientAddress === '127.0.0.1' &&
      v.getStack === 'function' &&
      v.depth === 0 &&
      v.error === false &&
      v.isInRender === true &&
      v.remoteData === null,
    info: 'withSvelteKitStore builds the mock event/state SvelteKit internals expect (child process: the fake kit exists before the first loadKit)',
  },
] satisfies Test[]

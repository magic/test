import type { ResolveHookContext, ResolveFnOutput } from 'node:module'
import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

import fs from '@magic/fs'

import { resolveQueryImportSync } from '#src/bin/lib/tsLoader/queries.js'

const context = {} as ResolveHookContext

/** Resolve a bare fixture file to its file URL — stands in for Node's resolve. */
const fileResolver =
  (file: string): ((spec: string) => ResolveFnOutput) =>
  () => ({
    url: pathToFileURL(file).href,
    shortCircuit: true,
  })

const throwingResolver = (): ResolveFnOutput => {
  throw new Error('cannot resolve')
}

const makeSource = async (content: string): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-queries-'))
  const file = path.join(dir, 'source.mjs')
  await fs.writeFile(file, content)
  return file
}

const readStub = (url: string): Promise<string> => fs.readFile(fileURLToPath(url), 'utf-8')

export default [
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?url',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).trim()
    },
    expect: (stub: string) => stub.startsWith('export default "file://') && stub.endsWith('.mjs"'),
    info: '?url stubs the default export to the resolved URL string',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?worker&url',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).trim()
    },
    expect: (stub: string) => stub.startsWith('export default "file://'),
    info: '?worker&url behaves like ?url (the URL string, not the factory)',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?worker',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).includes('WorkerStub')
    },
    expect: true,
    info: '?worker stubs a Worker factory that fails fast',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?worker',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      const mod = (await import(result.url)) as { default: new () => unknown }
      try {
        new mod.default()
        return 'did not throw'
      } catch (e) {
        return (e as Error).message.includes('Web Workers are not supported')
      }
    },
    expect: true,
    info: 'the worker stub throws a descriptive error when constructed',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?raw',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).includes('export const answer = 42')
    },
    expect: true,
    info: '?raw inlines the file contents as a string',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const result = resolveQueryImportSync(
        './source.mjs?inline',
        context,
        fileResolver(file) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).includes('export const answer = 42')
    },
    expect: true,
    info: '?inline behaves like ?raw',
  },
  {
    fn: () =>
      resolveQueryImportSync('./source.mjs?somebodyknows', context, throwingResolver as never),
    expect: null,
    info: 'unknown query suffixes fall through (null = legacy resolution)',
  },
  {
    fn: () => resolveQueryImportSync('./source.mjs', context, throwingResolver as never),
    expect: null,
    info: 'specifiers without a query are never touched',
  },
  {
    fn: () => resolveQueryImportSync('?url', context, throwingResolver as never),
    expect: null,
    info: 'an empty base specifier is rejected',
  },
  {
    fn: () => resolveQueryImportSync('./missing.mjs?url', context, throwingResolver as never),
    expect: null,
    info: 'unresolvable bases fall through so the legacy path reports the error',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      // nextResolve fails, the full magic-path fallback succeeds
      const result = resolveQueryImportSync(
        './source.mjs?url',
        context,
        throwingResolver as never,
        (() => ({ url: pathToFileURL(file).href, shortCircuit: true })) as never,
      )
      if (!result) {
        return 'no result'
      }
      return (await readStub(result.url)).startsWith('export default "file://')
    },
    expect: true,
    info: 'the fallback resolver (vite aliases, #lib, packages) is used when Node cannot resolve',
  },
  {
    fn: () =>
      resolveQueryImportSync('https://example.com/x.mjs?raw', context, (() => ({
        url: 'https://example.com/x.mjs',
        shortCircuit: true,
      })) as never),
    expect: null,
    info: '?raw on a non-file base (remote) falls through — no contents to inline',
  },
  {
    fn: () =>
      resolveQueryImportSync('./ghost.mjs?raw', context, (() => ({
        url: pathToFileURL('/nonexistent/ghost.mjs').href,
        shortCircuit: true,
      })) as never),
    expect: null,
    info: '?raw on an unreadable file falls through so the legacy path surfaces the error',
  },
  {
    fn: async () => {
      const file = await makeSource('export const answer = 42\n')
      const a = resolveQueryImportSync(
        './cached-spec.mjs?raw',
        context,
        fileResolver(file) as never,
      )
      const b = resolveQueryImportSync('./cached-spec.mjs?raw', context, throwingResolver as never)
      return a !== null && a === b
    },
    expect: true,
    info: 'the stub cache answers repeat specifiers without re-resolving',
  },
] satisfies Test[]

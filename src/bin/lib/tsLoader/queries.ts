/**
 * Vite-style query imports (?worker&url, ?worker, ?url, ?raw, ?inline).
 * Extracted from src/bin/lib/tsLoader.ts.
 *
 * Vite rewrites these specifiers at build time; Node has no equivalent, so
 * without handling, `import url from 'x.mjs?worker&url'` resolves to the REAL
 * file and evaluates it as an ordinary module — a worker script needs `self`
 * (crashes outside a DOM context) and exports no default (the import silently
 * becomes `undefined`). We serve a deterministic stub instead, matching Vite
 * semantics:
 *   ?worker&url / ?url  → default export: the URL string of the real file
 *   ?worker             → default export: a Worker factory that fails fast
 *   ?raw / ?inline      → default export: the file contents as a string
 * Unknown query suffixes fall through to the legacy resolution path (Node
 * tolerates and ignores the query) — no behavior change for other tools' query
 * idioms. Specifiers without `?` are never affected.
 */

import type { ResolveFnOutput, ResolveHookContext } from 'node:module'

import crypto from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

import { CACHE_DIR, getCwd } from '../../../constants.js'
import { fileExists, mkdirpSync, readText, writeTextAtomic } from '../sync/syncFs.js'
import { queryStubCache } from './cache.js'

const WORKER_STUB_SOURCE = [
  'export default class WorkerStub {',
  '  constructor() {',
  '    throw new Error(',
  '      "Web Workers are not supported in @magic/test — the worker script is not executed; stub the worker in your test instead.",',
  '    )',
  '  }',
  '}',
  '',
].join('\n')

export type QueryKind = 'worker-url' | 'worker' | 'url' | 'raw' | 'inline' | null

type NextResolve = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput

export const resolveQueryImportSync = (
  specifier: string,
  context: ResolveHookContext,
  nextResolve: NextResolve,
  /** Full resolve-hook fallback (resolve.ts resolveSync) — avoids a circular
   *  import by being passed in. Same semantics as the pre-split monolith. */
  fallbackResolve?: (
    specifier: string,
    context: ResolveHookContext,
    nextResolve: NextResolve,
  ) => ResolveFnOutput,
): { url: string; shortCircuit: boolean } | null => {
  const qIdx = specifier.indexOf('?')
  const base = specifier.slice(0, qIdx)
  if (!base) {
    return null
  }
  const query = new URLSearchParams(specifier.slice(qIdx + 1))
  const kind: QueryKind = query.has('worker')
    ? query.has('url')
      ? 'worker-url'
      : 'worker'
    : query.has('raw')
      ? 'raw'
      : query.has('inline')
        ? 'inline'
        : query.has('url')
          ? 'url'
          : null
  if (!kind) {
    return null // unknown query → legacy behavior
  }

  const cached = queryStubCache.get(specifier)
  if (cached) {
    return cached
  }

  // Resolve the base specifier: Node's standard resolution first (covers bare
  // package subpaths, relative paths, file: URLs), then the full magic path
  // (vite aliases, #lib, package handling) as fallback.
  let baseUrl: string | null = null
  try {
    baseUrl = nextResolve(base, context).url
  } catch {
    try {
      baseUrl = fallbackResolve ? fallbackResolve(base, context, nextResolve).url : null
    } catch {
      return null // unresolvable → let the legacy path report the error
    }
  }
  if (!baseUrl) {
    return null
  }

  let stub: string
  if (kind === 'worker') {
    stub = WORKER_STUB_SOURCE
  } else if (kind === 'worker-url' || kind === 'url') {
    stub = `export default ${JSON.stringify(baseUrl)}\n`
  } else {
    // ?raw / ?inline: the file contents as a string. A non-file base (remote,
    // virtual) has no contents — fall through to legacy resolution.
    if (!baseUrl.startsWith('file://')) {
      return null
    }
    let content: string
    try {
      content = readText(fileURLToPath(baseUrl))
    } catch {
      return null // unreadable → legacy path surfaces a readable error
    }
    stub = `export default ${JSON.stringify(content)}\n`
  }

  // Stub files live under the cache dir (coverage-excluded), named by the
  // specifier hash so the same specifier always maps to the same module.
  const hash = crypto.createHash('sha256').update(specifier).digest('hex').slice(0, 16)
  const stubPath = path.join(getCwd(), CACHE_DIR, 'virtual-stubs', `${hash}.mjs`)
  if (!fileExists(stubPath)) {
    mkdirpSync(path.dirname(stubPath))
    writeTextAtomic(stubPath, stub)
  }
  const result = { url: pathToFileURL(stubPath).href, shortCircuit: true }
  queryStubCache.set(specifier, result)
  return result
}

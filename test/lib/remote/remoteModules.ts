import type { Test } from '#src/types.js'

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import fs from '@magic/fs'

import { fetchRemoteModule, materializeRemoteModule } from '#lib/remote/remoteModules.js'
import { CACHE_DIR } from '#src/constants.js'

/**
 * The remote-module fetcher against a LOCAL node:http server — the module
 * must go through node:http (not the happy-dom global fetch), and a local
 * server exercises the real socket path: success, per-URL request dedup,
 * relative-specifier rewriting, the cached-copy fallback, and (in a child
 * process, because the timeout is read from env at MODULE LOAD) the hard
 * timeout.
 */

const REMOTE_DIR = path.join(process.cwd(), CACHE_DIR, 'remote')

const destFor = (url: string): string =>
  path.join(REMOTE_DIR, crypto.createHash('sha1').update(url).digest('hex') + '.mjs')

type Fixture = {
  url: (name: string) => string
  server: http.Server
  port: number
  requests: Map<string, number>
}

const startServer = async (routes: Record<string, string>): Promise<Fixture> => {
  const requests = new Map<string, number>()
  const server = http.createServer((req, res) => {
    const name = (req.url ?? '/').split('?')[0]!
    requests.set(name, (requests.get(name) ?? 0) + 1)
    const body = routes[name]
    if (body === undefined) {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
      return
    }
    res.writeHead(200, { 'content-type': 'text/javascript' })
    res.end(body)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  return {
    url: name => `http://127.0.0.1:${port}/${name}?run=${process.pid}-${Date.now()}`,
    server,
    port,
    requests,
  }
}

const fx = await startServer({
  '/mod.js': "export const value = 1\nexport * from './util.js'\n",
  '/mod2.js': 'export const value = 2\n',
  '/rewrite.js': [
    "import './core.js'",
    "import { x } from './dep.js'",
    "export * from '../shared/util.js'",
    "const u = new URL('./sibling.js', import.meta.url)",
    "await import('./lazy.js')",
  ].join('\n'),
})

// Module-level URLs so afterAll can clean the materialized cache files.
// DEDUPE_URL is separate from MOD_URL on purpose: the server counts EVERY
// request per route, and the plain-fetch test hits MOD_URL too — sharing it
// would make the dedup counter racy (tests run concurrently).
const MOD_URL = fx.url('mod.js')
const REWRITE_URL = fx.url('rewrite.js')
const DEDUPE_URL = fx.url('mod2.js')

const runInChild = (code: string, env: Record<string, string>): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
    })
    let out = ''
    child.stdout.on('data', d => (out += String(d)))
    child.stderr.on('data', d => (out += String(d)))
    child.on('error', reject)
    child.on('close', () => resolve(out))
  })

export default {
  afterAll: async () => {
    fx.server.close()
    await fs.rm(destFor(DEDUPE_URL), { force: true })
    await fs.rm(destFor(REWRITE_URL), { force: true })
  },
  tests: [
    {
      fn: () => fetchRemoteModule(MOD_URL),
      expect: (js: string) => js.includes('export const value = 1'),
      info: 'fetchRemoteModule returns the served source',
    },
    {
      fn: async () => {
        try {
          await fetchRemoteModule(fx.url('missing.js'))
          return 'no throw'
        } catch (e) {
          return e instanceof Error ? e.message.length > 0 : false
        }
      },
      expect: (v: string | boolean) => v !== 'no throw' && v === true,
      info: 'a 404 response rejects instead of resolving with the error page',
    },
    {
      fn: async () => {
        const a = await materializeRemoteModule(DEDUPE_URL)
        const b = await materializeRemoteModule(DEDUPE_URL)
        // the server counts by PATHNAME — the full URL's query differs per call
        const name = new URL(DEDUPE_URL).pathname
        return {
          same: a === b,
          requests: fx.requests.get(name) ?? 0,
          onDisk: await fs.exists(destFor(DEDUPE_URL)),
        }
      },
      expect: (v: { same: boolean; requests: number; onDisk: boolean }) =>
        v.same === true && v.requests === 1 && v.onDisk === true,
      info: 'materializeRemoteModule dedups per URL: one HTTP request, one file URL, cached on disk',
    },
    {
      fn: async () => {
        const fileUrl = await materializeRemoteModule(REWRITE_URL)
        const source = await fs.readFile(fileURLToPath(fileUrl), 'utf-8')
        return {
          isFileUrl: fileUrl === pathToFileURL(destFor(REWRITE_URL)).href,
          hasAbsolute: source.includes(`http://127.0.0.1:${fx.port}/core.js`),
          noRelative: !source.includes("from './core.js'") && !source.includes("from './dep.js'"),
          keptUnmatched: source.includes('import.meta.url'),
        }
      },
      expect: (v: {
        isFileUrl: boolean
        hasAbsolute: boolean
        noRelative: boolean
        keptUnmatched: boolean
      }) => v.isFileUrl && v.hasAbsolute && v.noRelative && v.keptUnmatched,
      info: 'relative specifiers in the fetched source are rewritten to absolute remote URLs',
    },
    {
      fn: async () => {
        // nothing listens on port 1 — the fetch fails and no cached copy
        // exists, so the error must surface (not be swallowed)
        const dead = 'http://127.0.0.1:1/dead.js'
        try {
          await materializeRemoteModule(dead)
          return 'no throw'
        } catch (e) {
          return e instanceof Error ? e.message.length > 0 : false
        }
      },
      expect: (v: string | boolean) => v !== 'no throw' && v === true,
      info: 'an unreachable remote with no cached copy rejects (the error is not swallowed)',
    },
    {
      fn: async () => {
        // fallback: the cached copy exists on disk, the remote is unreachable.
        // The in-process promise cache cannot be evicted from a test, so the
        // "fetch fails, disk copy exists" state is constructed directly.
        const url = `http://127.0.0.1:1/fallback-${process.pid}-${Date.now()}.js`
        const dest = destFor(url)
        await fs.mkdirp(path.dirname(dest))
        await fs.writeFile(dest, 'export const cached = true\n')
        try {
          const fileUrl = await materializeRemoteModule(url)
          return { served: fileUrl === pathToFileURL(dest).href }
        } finally {
          await fs.rm(dest, { force: true })
        }
      },
      expect: (v: { served: boolean }) => v.served === true,
      info: 'a failed fetch falls back to the cached copy on disk (warn + serve)',
    },
    {
      fn: async () => {
        // the timeout is read from env at module load — child process with a
        // server that accepts the connection and never responds
        const out = await runInChild(
          [
            "const http = await import('node:http')",
            'const srv = http.createServer(() => {})',
            "await new Promise(r => srv.listen(0, '127.0.0.1', r))",
            'const port = srv.address().port',
            "const { fetchRemoteModule } = await import(process.cwd() + '/dist/lib/remote/remoteModules.js')",
            'try {',
            '  await fetchRemoteModule(`http://127.0.0.1:${port}/hang.js`)',
            "  console.log('NO_THROW')",
            '} catch (e) {',
            "  console.log('ERR: ' + e.message)",
            '} finally {',
            '  srv.close()',
            '}',
          ].join('\n'),
          { MAGIC_TEST_REMOTE_TIMEOUT_MS: '200' },
        )
        return out.includes('Timed out fetching remote module')
      },
      expect: true,
      info: 'a server that accepts but never responds trips the hard timeout (child: env read at module load)',
    },
  ],
} satisfies { afterAll: () => Promise<void>; tests: Test[] }

import type { RawSourceMap } from '../../lib/coverage/types.js'

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

import is from '@magic/types'

import { transpileWithSourceMap } from '../../bin/lib/tsTranspile.js'

/**
 * Module servers for browser mode.
 *
 * Two servers:
 *
 *  - {@link startModuleServer} — thin-slice: serves a fixed set of
 *    already-transpiled module sources plus a runner page. Used by the
 *    original slice demo.
 *
 *  - {@link startFileServer} — real module serving: serves files on demand from
 *    disk under a path-preserving `/@fs<abs>` URL scheme (TypeScript is
 *    transpiled per request), with an inline import map so the browser resolves
 *    bare / scoped / alias specifiers the GraphResolver produced. Relative
 *    imports resolve natively because `/@fs<abs>` preserves directory
 *    structure.
 *
 * Both bind an ephemeral loopback port and return the runner URL.
 */

export interface BrowserModule {
  /** URL path the page imports, e.g. `/m/runtime.js`. */
  path: string
  /** JavaScript source to serve (already transpiled). */
  source: string
}

export interface ModuleServer {
  /** Origin URL of the runner page (e.g. `http://127.0.0.1:PORT/`). */
  url: string
  close: () => Promise<void>
}

const RUNNER_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <script type="importmap">{ "imports": {} }</script>
  </head>
  <body>
    <script type="module">
      import { runPage } from '/m/runtime.js'
      import testCollection from '/m/test.js'
      import { browserOnly } from '/m/filter.js'
      runPage(browserOnly(testCollection))
    </script>
  </body>
</html>
`

/** Start the thin-slice module server (fixed pre-transpiled sources). */
export const startModuleServer = (modules: BrowserModule[]): Promise<ModuleServer> => {
  const byPath = new Map(modules.map(m => [m.path, m]))

  const server = http.createServer((req, res) => {
    const [url = '/'] = (req.url || '/').split('?')

    if (url === '/' || url === '/__runner.html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(RUNNER_HTML)
      return
    }

    const mod = byPath.get(url)
    if (mod) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.end(mod.source)
      return
    }

    res.statusCode = 404
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('not found')
  })

  return listen(server)
}

/**
 * One file served by {@link startFileServer}, recorded for the coverage
 * pipeline: the browser's V8 coverage carries the SERVED url
 * (`http://host/@fs<abs>.js`); this maps it back to the file on disk plus the
 * source map + line structure needed to remap coverage onto the original.
 */
export interface ServedTranspilation {
  /** the requested absolute path (decoded from `/@fs<...>`) */
  requested: string
  /** the file on disk actually served (the .js→.ts fallback resolved) */
  resolved: string
  /** inline source map (TS only), null for plain JS or a missing map */
  map: RawSourceMap | null
  /** per-line lengths of the served code (V8 source-map-cache format) */
  lineLengths: number[]
}

/** A running file server: plus the record of everything it served. */
export interface FileServer extends ModuleServer {
  served: Map<string, ServedTranspilation>
}

export interface FileServerOptions {
  /** Bare / scoped / alias specifier → `/@fs/` URL (from the GraphResolver). */
  importMap: Record<string, string>
  /** `/@fs/` URL of the browser runtime module. */
  runtimeUrl: string
  /** `/@fs/` URL of the `browserOnly` filter module. */
  filterUrl: string
  /** `/@fs/` URL of the entry test module. */
  entryUrl: string
  /**
   * Context handed to `runPage` (pkg/parent/timeout): the runner mirrors the
   * node runner's suite naming, which the browser cannot derive from the
   * collection alone (the file key lives on the node side).
   */
  context?: Record<string, unknown>
}

const TS_RE = /\.(ts|tsx|mts|cts)$/

const JS_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs']

/**
 * Resolve a served `/@fs` path to a readable file.
 *
 * Handles the TS-ESM convention: source writes `./x.js` but the file on disk
 * is `x.ts` (the GraphResolver already applies the same fallback when it
 * walks the graph — relative specifiers bypass the import map and resolve
 * natively in the browser, so the server must apply it too).
 */
const resolveServedFile = (absPath: string): string | null => {
  try {
    if (fs.statSync(absPath).isFile()) {
      return absPath
    }
  } catch {
    // not there — try the TS source variants
  }
  const ext = path.extname(absPath)
  if (JS_EXTENSIONS.includes(ext)) {
    const stem = absPath.slice(0, absPath.length - ext.length)
    for (const candidate of [`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`]) {
      try {
        if (fs.statSync(candidate).isFile()) {
          return candidate
        }
      } catch {
        // keep trying
      }
    }
  }
  return null
}

const fileRunnerHtml = (o: FileServerOptions): string => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <script type="importmap">${JSON.stringify({ imports: o.importMap })}</script>
  </head>
  <body>
    <script type="module">
      import { runPage } from '${o.runtimeUrl}'
      import testCollection from '${o.entryUrl}'
      import { browserOnly } from '${o.filterUrl}'
      runPage(browserOnly(testCollection), ${JSON.stringify(o.context ?? {})})
    </script>
  </body>
</html>
`

/**
 * Start the real-module file server.
 *
 * Serves the runner page at `/` and any `/@fs<abs>` path by reading the file
 * from disk, transpiling TypeScript to ESM on the fly (WITH an inline source
 * map — the coverage pipeline remaps browser V8 ranges through it), and
 * serving it as a JavaScript module. Every served file is recorded in
 * `server.served`, keyed by the requested absolute path.
 */
export const startFileServer = (options: FileServerOptions): Promise<FileServer> => {
  const served = new Map<string, ServedTranspilation>()

  const server = http.createServer((req, res) => {
    const [url = '/'] = (req.url || '/').split('?')

    if (url === '/' || url === '/__runner.html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(fileRunnerHtml(options))
      return
    }

    if (url.startsWith('/@fs/')) {
      const absPath = decodeURIComponent(url.slice('/@fs'.length))
      const file = resolveServedFile(absPath)
      if (file) {
        try {
          const code = fs.readFileSync(file, 'utf8')
          if (TS_RE.test(file)) {
            const { outputText, map } = transpileWithSourceMap(code, file)
            served.set(absPath, {
              requested: absPath,
              resolved: file,
              map,
              lineLengths: outputText.split('\n').map(l => l.length),
            })
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            res.end(outputText)
          } else {
            served.set(absPath, { requested: absPath, resolved: file, map: null, lineLengths: [] })
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            res.end(code)
          }
        } catch {
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('not found')
        }
        return
      }
      res.statusCode = 404
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.end('not found')
      return
    }

    // The headless browser fetches /favicon.ico unprompted; answer 204 so the
    // run output stays free of benign 404 lines.
    if (url === '/favicon.ico') {
      res.statusCode = 204
      res.end()
      return
    }

    res.statusCode = 404
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('not found')
  })

  return listenFileServer(server, served)
}

/** Like {@link listen}, but also exposes the served-file record. */
const listenFileServer = (
  server: http.Server,
  served: Map<string, ServedTranspilation>,
): Promise<FileServer> => listen(server).then(base => ({ ...base, served }))

const listen = (server: http.Server): Promise<ModuleServer> =>
  new Promise<ModuleServer>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || is.str(address)) {
        reject(new Error('server.address() unavailable after listen'))
        return
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/`,
        close: () =>
          new Promise<void>(done => {
            server.close(() => done())
          }),
      })
    })
  })

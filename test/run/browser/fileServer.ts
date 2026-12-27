import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

import { startFileServer } from '#src/run/browser/server.js'

const get = (url: string): Promise<{ status: number; type: string; body: string }> =>
  new Promise((resolve, reject) => {
    http
      .get(url, res => {
        const chunks: Buffer[] = []
        res.on('data', c => chunks.push(c))
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            type: String(res.headers['content-type'] ?? ''),
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        )
      })
      .on('error', reject)
  })

export default [
  {
    fn: async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-fileserver-'))
      const tsFile = path.join(dir, 'x.ts')
      fs.writeFileSync(tsFile, 'export const value = 1 + 1\n')

      const server = await startFileServer({
        importMap: {},
        runtimeUrl: '/@fs/nowhere/runtime.js',
        filterUrl: '/@fs/nowhere/filter.js',
        entryUrl: '/@fs/nowhere/entry.js',
      })

      try {
        // The TS-ESM convention: the browser requests x.js, the disk has x.ts.
        const jsReq = await get(`${server.url}@fs${tsFile.replace(/\.ts$/, '.js')}`)
        const tsReq = await get(`${server.url}@fs${tsFile}`)
        const missing = await get(`${server.url}@fs${path.join(dir, 'nope.js')}`)
        const favicon = await get(`${server.url}favicon.ico`)

        // TS is served WITH an inline source map (coverage remapping + real
        // stack traces), and the served record maps the requested .js path to
        // the resolved .ts file with the map + line lengths.
        const servedJs = server.served.get(tsFile.replace(/\.ts$/, '.js'))
        const servedTs = server.served.get(tsFile)

        return (
          jsReq.status === 200 &&
          jsReq.type.includes('text/javascript') &&
          jsReq.body.includes('export const value') &&
          jsReq.body.includes('//# sourceMappingURL=data:application/json;base64,') &&
          tsReq.status === 200 &&
          missing.status === 404 &&
          favicon.status === 204 &&
          servedJs !== undefined &&
          servedJs.resolved === tsFile &&
          servedJs.map !== null &&
          typeof servedJs.map.mappings === 'string' &&
          servedJs.lineLengths.length > 0 &&
          servedTs !== undefined &&
          servedTs.resolved === tsFile
        )
      } finally {
        await server.close()
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'file server: .js->.ts fallback, direct .ts, 404, favicon 204',
  },
  {
    fn: async () => {
      const server = await startFileServer({
        importMap: { '@scope/pkg': '/@fs/some/file.js' },
        runtimeUrl: '/@fs/rt.js',
        filterUrl: '/@fs/filter.js',
        entryUrl: '/@fs/entry.js',
        context: { pkg: '/f.ts', parent: '/f.ts', timeout: 1234 },
      })

      try {
        const page = await get(server.url)
        return (
          page.status === 200 &&
          page.type.includes('text/html') &&
          page.body.includes('"@scope/pkg":"/@fs/some/file.js"') &&
          page.body.includes("from '/@fs/rt.js'") &&
          page.body.includes("from '/@fs/entry.js'") &&
          page.body.includes('"timeout":1234')
        )
      } finally {
        await server.close()
      }
    },
    expect: true,
    info: 'runner page: inline import map, module URLs, runPage context',
  },
]

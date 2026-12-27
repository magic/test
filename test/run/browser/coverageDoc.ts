import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { transpileWithSourceMap } from '#src/bin/lib/tsTranspile.js'
import { buildBrowserCoverageDoc, writeBrowserCoverage } from '#src/run/browser/runner.js'

const ORIGIN = 'http://127.0.0.1:9999'

export default [
  {
    fn: () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-covdoc-'))
      const tsFile = path.join(dir, 'x.ts')
      fs.writeFileSync(tsFile, 'export const value = 1\n')
      const jsFile = path.join(dir, 'y.js')
      fs.writeFileSync(jsFile, 'export const other = 2\n')

      const served = new Map()
      served.set(`${tsFile}.js`, {
        requested: `${tsFile}.js`,
        resolved: tsFile,
        map: { version: 3, sources: ['x.ts'], names: [], mappings: 'AAAA' },
        lineLengths: [21],
      })
      served.set(jsFile, { requested: jsFile, resolved: jsFile, map: null, lineLengths: [] })

      const doc = buildBrowserCoverageDoc(
        [
          // a served TS module (requested as .js, resolved to .ts)
          {
            scriptId: 1,
            url: `${ORIGIN}/@fs${tsFile}.js`,
            functions: [
              {
                functionName: 'value',
                isBlockCoverage: true,
                ranges: [{ startOffset: 0, endOffset: 21, count: 3 }],
              },
            ],
          },
          // a served plain-JS module
          {
            scriptId: 2,
            url: `${ORIGIN}/@fs${jsFile}`,
            functions: [],
          },
          // NOT served by our file server: must be dropped
          { scriptId: 3, url: `${ORIGIN}/other/path.js`, functions: [] },
          // wrong origin: must be dropped
          { scriptId: 4, url: 'http://evil.example/@fs/etc/passwd', functions: [] },
          // a data: url: must be dropped
          { scriptId: 5, url: 'data:text/javascript,boom', functions: [] },
        ],
        served,
        ORIGIN,
      )

      const cache = doc['source-map-cache'] ?? {}
      const tsEntry = cache[tsFile]
      const ok =
        doc.result.length === 2 &&
        doc.result[0]?.url === `file://${tsFile}` &&
        doc.result[0]?.functions[0]?.ranges[0]?.count === 3 &&
        doc.result[1]?.url === `file://${jsFile}` &&
        // TS entry contributes a source-map-cache entry keyed by the RESOLVED
        // path (what loadCoverage/convertScript look up), plain JS does not
        tsEntry !== undefined &&
        cache[jsFile] === undefined &&
        tsEntry.lineLengths?.join(',') === '21'

      fs.rmSync(dir, { recursive: true, force: true })
      return ok
    },
    expect: true,
    info: 'buildBrowserCoverageDoc: served urls -> file:// entries, map cache for TS, foreign urls dropped',
  },
  {
    fn: () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-covwrite-'))
      const prev = process.env.NODE_V8_COVERAGE
      process.env.NODE_V8_COVERAGE = dir
      try {
        const wrote = writeBrowserCoverage({
          result: [
            {
              scriptId: 1,
              url: 'file:///some/x.ts',
              functions: [],
            },
          ],
          'source-map-cache': {},
        })
        const files = fs.readdirSync(dir)
        const wroteEmpty = writeBrowserCoverage({ result: [], 'source-map-cache': {} })
        return (
          wrote === true &&
          files.length === 1 &&
          files[0]?.startsWith('coverage-browser-') === true &&
          wroteEmpty === false
        )
      } finally {
        if (prev === undefined) {
          delete process.env.NODE_V8_COVERAGE
        } else {
          process.env.NODE_V8_COVERAGE = prev
        }
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
    expect: true,
    info: 'writeBrowserCoverage: writes into NODE_V8_COVERAGE, skips empty docs',
  },
  {
    fn: () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-covts-'))
      const file = path.join(dir, 'z.ts')
      const { outputText, map } = transpileWithSourceMap('export const z = 1 as number\n', file)
      return (
        outputText.includes('export const z = 1;') &&
        outputText.includes('//# sourceMappingURL=data:application/json;base64,') &&
        map !== null &&
        typeof map.mappings === 'string' &&
        map.mappings.length > 0 &&
        Array.isArray(map.sources)
      )
    },
    expect: true,
    info: 'transpileWithSourceMap: code carries an inline map, map is decoded',
  },
]

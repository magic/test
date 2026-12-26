// End-to-end proof of REAL module serving: a `.ts` test importing a BARE
// specifier (`@magic/types`, which is ESM-only — exports just an "import"
// condition). The GraphResolver walks the import graph, resolves the bare
// specifier to an absolute path, and emits an import map; the file server
// serves the graph under path-preserving `/@fs/` URLs (transpiling TS on the
// fly); Chromium runs the test. If the bare import did not resolve, the test
// module would fail to load and no results would appear.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createCdpDriver } from './dist/run/browser/drivers/cdp.js'
import { createDefaultDeps, resolveBrowser } from './dist/run/browser/resolveBrowser.js'
import { buildGraph, urlFor } from './dist/run/browser/resolver/index.js'
import { startFileServer } from './dist/run/browser/server.js'

const repo = path.dirname(fileURLToPath(import.meta.url))
const runtimeAbs = path.join(repo, 'src/run/browser/runtime/index.ts')
const filterAbs = path.join(repo, 'src/run/browser/filter.ts')

const dir = mkdtempSync(path.join(tmpdir(), 'magic-browser-slice-'))
const testTs = path.join(dir, 'test.ts')
writeFileSync(
  testTs,
  [
    `import is from '@magic/types'`,
    `export default [{ fn: () => is.string('hello'), expect: true, browser: true, name: 'bare-import' }]`,
    '',
  ].join('\n'),
)

let driver = null
let server = null
let exitCode = 1
try {
  const graph = buildGraph(testTs)
  console.log('import map:', JSON.stringify(graph.importMap, null, 2))

  server = await startFileServer({
    importMap: graph.importMap,
    runtimeUrl: urlFor(runtimeAbs),
    filterUrl: urlFor(filterAbs),
    entryUrl: urlFor(testTs),
  })
  console.log('module server:', server.url)

  const browser = await resolveBrowser(createDefaultDeps())
  if (!browser) {
    throw new Error('no browser resolved')
  }
  console.log('browser:', browser.name, browser.executable)

  driver = createCdpDriver({
    executable: browser.executable,
    args: ['--no-sandbox', '--disable-gpu'],
  })
  await driver.launch()
  console.log('chromium launched')

  const page = await driver.newPage(server.url)
  const events = []
  page.onEvent(e => events.push(e))

  let done = false
  for (let i = 0; i < 100; i++) {
    done = await page.evaluate('window.__MAGIC_TEST_DONE__ === true')
    if (done) {
      break
    }
    await new Promise(r => setTimeout(r, 100))
  }
  const results = done ? await page.evaluate('window.__MAGIC_TEST_RESULTS__') : null
  const error = done ? await page.evaluate('window.__MAGIC_TEST_ERROR__ || null') : null

  console.log('done:', done)
  console.log('results:', JSON.stringify(results, null, 2))
  if (error) {
    console.log('page error:', error)
  }
  if (events.length) {
    console.log('page events:', JSON.stringify(events, null, 2))
  }

  const passed = Array.isArray(results) && results.length === 1 && results[0].pass === true
  console.log(
    passed
      ? 'PASS: bare specifier (@magic/types) resolved + ran in Chromium'
      : 'FAIL: browser test did not pass',
  )
  exitCode = passed ? 0 : 1
} catch (e) {
  console.error('harness error:', e)
} finally {
  if (driver) {
    await driver.close().catch(() => {})
  }
  if (server) {
    await server.close().catch(() => {})
  }
  rmSync(dir, { recursive: true, force: true })
}
process.exit(exitCode)

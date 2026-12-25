import path from 'node:path'

import fs from '@magic/fs'

/**
 * Exit-guard fixture: records a compile into the persistent cache manifest
 * (the recordCompile path) then exits WITHOUT process.exit. Same hang class
 * as compile-child.mjs, different entry point.
 */
import {
  recordCompile,
  readSource,
  teardownManifestWorkers,
} from '../../../dist/lib/caches/persistentCache.js'

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..')
const dir = path.join(repoRoot, 'node_modules/.magic-test-cache/exit-guard-record')
await fs.mkdir(dir, { recursive: true })
const source = path.join(dir, 'Rec.svelte')
await fs.writeFile(source, '<div>record fixture</div>')

const { version } = await readSource(source)
await recordCompile(source, 'export default {}\n', version)
await fs.rm(dir, { recursive: true, force: true })
teardownManifestWorkers()

console.log('RECORDED_AND_DONE')
// no process.exit — natural exit is the assertion

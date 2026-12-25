import path from 'node:path'

import fs from '@magic/fs'

/**
 * Exit-guard fixture: compiles a .svelte file via compileSvelteWithWrite —
 * the exact path that spawns the manifest writer worker — then exits WITHOUT
 * process.exit. Run under scripts/perf/exit-guard.mjs: a manifest-worker ref
 * leak hangs this child (exit 99 via backstop); the fixed code exits 0.
 */
import { compileSvelteWithWrite } from '../../../dist/lib/svelte/compile/compileSvelteWithWrite.js'

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..')
const dir = path.join(repoRoot, 'node_modules/.magic-test-cache/exit-guard-fixture')
await fs.mkdir(dir, { recursive: true })
const file = path.join(dir, 'Plain.svelte')
await fs.writeFile(file, '<div>exit-guard fixture</div>')

await compileSvelteWithWrite(file)
await fs.rm(dir, { recursive: true, force: true })

console.log('COMPILED_AND_DONE')
// no process.exit — natural exit is the assertion

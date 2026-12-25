import path from 'node:path'

/**
 * Micro: manifest mutation ops — worker-routed vs local (OPEN_ISSUES.md §1,
 * PERF.md §4.3 "manifest-ops.mjs: mutateManifest via worker vs local; lock
 * cost; exit behavior").
 *
 * mutateManifest routes through the dedicated manifest writer worker (the
 * fix for the starved-caller lock hold); applyManifestMutationOnDisk applies
 * locally under the file lock. The worker-routed number includes the worker
 * round-trip; the local number includes the lock acquire.
 *
 * Exit behavior (the original leak: a process that mutated then had to be
 * killed) is NOT measured here — it is pinned by scripts/perf/fixtures/
 * record-compile.mjs under scripts/perf/exit-guard.mjs.
 */
import fs from '@magic/fs'

import { bench, repoRoot, rmrf, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('manifest')
const pc = await import(path.join(repoRoot, 'dist/lib/caches/persistentCache.js'))

// A stable source file whose manifest entry we mutate over and over.
const dir = path.join(cacheDir, 'src')
await fs.mkdir(dir, { recursive: true })
const source = path.join(dir, 'M.svelte')
await fs.writeFile(source, '<div>manifest bench</div>')
const { version } = await pc.readSource(source)

const mutation = { kind: 'set-source', path: source, entry: version }

// Warm the worker (first call spawns it; that cost must not land in the p50).
await pc.mutateManifest(mutation)

await bench('manifest', 'routed-worker', () => pc.mutateManifest(mutation), {
  iters: 40,
  note: 'mutateManifest: postMessage → worker applies under lock → response',
})

await bench('manifest', 'local-disk', () => pc.applyManifestMutationOnDisk(mutation), {
  iters: 40,
  note: 'applyManifestMutationOnDisk: direct locked read-modify-write',
})

await rmrf(cacheDir)

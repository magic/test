import path from 'node:path'

import fs from '@magic/fs'
import log from '@magic/log'

import { CACHE_DIR, getCwd } from '../../constants.js'
import { getCacheMaxBytes, walkCache, type CacheWalk } from './cap.js'
import { getInstalledSvelteVersion, getPipelineStamp, loadManifest } from './persistentCache.js'

/**
 * What is actually in the cache.
 *
 * Every phantom-failure investigation this cache has produced — a stale
 * artifact served after a pipeline change, a size cap that had never run, a
 * directory that only grew — was answered by looking at the disk. This is that
 * look, as a command: `t --cache`.
 */

/** First path segment under CACHE_DIR → report bucket. */
const bucketFor = (rel: string): string => {
  const top = rel.split(path.sep)[0]

  switch (top) {
    case 'transpile':
      return 'transpile'
    case 'remote':
      return 'remote'
    case 'resolve-transform':
      return 'resolveTransform'
    case 'virtual-stubs':
      return 'stubs'
    case 'node_modules_processed':
      return 'processed'
    case 'outside':
      return 'outside'
    default:
      // src/, node_modules/, … : manifest-tracked compile artifacts
      return 'compiled'
  }
}

const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : bytes >= 1024
      ? `${(bytes / 1024).toFixed(0)} KB`
      : `${bytes} B`

export interface CacheReport {
  dir: string
  missing: boolean
  bytes: number
  buckets: Record<string, { files: number; bytes: number }>
  entries: number
  svelteVersion: string
  /** What the manifest recorded, null when there is no manifest. */
  manifestVersion: string | null
  pipeline: string
  pipelineCurrent: boolean | 'unknown'
  svelteCurrent: boolean | 'unknown'
  capBytes: number
  /** Compiled artifacts with no manifest entry and no source on disk. */
  orphans: { files: number; bytes: number }
  transpileFiles: number
}

export const cacheReport = async (preWalked?: CacheWalk): Promise<CacheReport> => {
  const dir = path.join(getCwd(), CACHE_DIR)
  const walk = preWalked ?? (await walkCache(dir))

  const buckets: Record<string, { files: number; bytes: number }> = {}

  for (const file of walk.files) {
    const name = bucketFor(path.relative(dir, file.path))
    buckets[name] ??= { files: 0, bytes: 0 }
    buckets[name].files++
    buckets[name].bytes += file.size
  }

  const m = await loadManifest().catch(() => null)
  const entries = m ? Object.keys(m.sources).length : 0

  const pipeline = await getPipelineStamp()
  const installed = await getInstalledSvelteVersion()

  /*
   * Staleness verdict, compared against what THIS process would compile with.
   * 'unknown' means we could not compute the stamp (running from source), so
   * there is nothing to validate — which is worth saying out loud rather than
   * reporting as "current".
   */
  const pipelineCurrent: boolean | 'unknown' =
    pipeline === 'unknown' || !m ? 'unknown' : m.pipeline === pipeline

  const svelteCurrent: boolean | 'unknown' =
    installed === 'unknown' || !m ? 'unknown' : m.svelteVersion === installed

  /*
   * Orphans: compiled artifacts nothing will ever look up. A lookup goes
   * manifest entry → artifact, so an artifact whose entry is gone is dead
   * weight, and if its source is gone too it can never come back.
   */
  const known = new Set(m ? Object.keys(m.sources) : [])
  let orphanFiles = 0
  let orphanBytes = 0

  for (const file of walk.files) {
    if (
      bucketFor(path.relative(dir, file.path)) !== 'compiled' ||
      !file.path.endsWith('.svelte.js')
    ) {
      continue
    }

    const rel = path.relative(dir, file.path)
    const source = path.resolve(getCwd(), rel.slice(0, -'.js'.length))

    if (!known.has(source) && !(await fs.exists(source).catch(() => false))) {
      orphanFiles++
      orphanBytes += file.size
    }
  }

  return {
    dir,
    missing: walk.missing,
    bytes: walk.bytes,
    buckets,
    entries,
    svelteVersion: installed === 'unknown' ? '—' : installed,
    manifestVersion: m ? m.svelteVersion : null,
    pipeline: pipeline === 'unknown' ? 'not stamped (running from source)' : pipeline.slice(0, 12),
    pipelineCurrent,
    svelteCurrent,
    capBytes: getCacheMaxBytes(),
    orphans: { files: orphanFiles, bytes: orphanBytes },
    transpileFiles: buckets.transpile?.files ?? 0,
  }
}

const line = (label: string, value: string): string => `  ${label.padEnd(11)} ${value}`

/** Verdict for a stamp check: yes / no / "could not tell". */
const verdict = (current: boolean | 'unknown'): string =>
  current === 'unknown' ? 'not verified' : current ? 'current' : 'STALE — cache will be cleared'

export const formatCacheReport = (r: CacheReport): string[] => {
  if (r.missing) {
    return [`Cache: ${r.dir} — nothing cached yet`]
  }

  const lines: string[] = [
    `Cache: ${r.dir} — ${formatBytes(r.bytes)}, ${r.entries} manifest entries`,
  ]

  lines.push(
    line(
      'manifest',
      r.manifestVersion === null
        ? 'none (cold cache — every component compiles from source)'
        : `${r.entries} entries · svelte ${r.manifestVersion} · pipeline ${r.pipeline}`,
    ),
  )

  const compiled = r.buckets.compiled
  if (compiled) {
    lines.push(line('compiled', `${compiled.files} files · ${formatBytes(compiled.bytes)}`))
  }

  for (const [name, label] of [
    ['processed', 'processed'],
    ['outside', 'outside'],
    ['remote', 'remote'],
    ['resolveTransform', 'resolve'],
    ['stubs', 'stubs'],
  ] as const) {
    const bucket = r.buckets[name]
    if (bucket) {
      lines.push(line(label, `${bucket.files} files · ${formatBytes(bucket.bytes)}`))
    }
  }

  const transpile = r.buckets.transpile
  if (transpile) {
    lines.push(
      line(
        'transpile',
        `${transpile.files} files · ${formatBytes(transpile.bytes)} (cap 4096 files)`,
      ),
    )
  }

  lines.push(
    line(
      'stamps',
      r.manifestVersion === null
        ? 'n/a (no manifest)'
        : `svelte ${verdict(r.svelteCurrent)} · pipeline ${verdict(r.pipelineCurrent)}`,
    ),
  )

  if (r.capBytes > 0) {
    const pct = ((r.bytes / r.capBytes) * 100).toFixed(1)
    lines.push(line('cap', `${formatBytes(r.bytes)} of ${formatBytes(r.capBytes)} (${pct}%)`))
  } else {
    lines.push(line('cap', 'disabled (MAGIC_TEST_CACHE_MAX_MB=0)'))
  }

  if (r.orphans.files > 0) {
    lines.push(
      line(
        'orphans',
        `${r.orphans.files} artifacts with no entry and no source · ${formatBytes(r.orphans.bytes)}`,
      ),
    )
  }

  return lines
}

/** Convenience for the CLI: print the report through the logger. */
export const printCacheReport = async (): Promise<void> => {
  try {
    log(`\n${formatCacheReport(await cacheReport()).join('\n')}\n`)
  } catch (e) {
    log.error(`cache report failed: ${e instanceof Error ? e.message : String(e)}`)
  }
}

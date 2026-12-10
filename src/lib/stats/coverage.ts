import type { CoverageOptions, FileCoverage } from '../coverage/types.js'

import path from 'node:path'

import { buildCoverageMap, findStaleBuildFiles } from '../coverage/index.js'
import { printTextReport } from '../coverage/text.js'

export type { CoverageOptions }

/**
 * Warns when the coverage map was assembled from a stale `dist` build.
 *
 * See findStaleBuildFiles for the mechanism. The numbers in that situation are
 * not merely noisy — the function metric is understated and the statement
 * metric overstated — so it is worth saying out loud rather than letting a
 * silently wrong table ship.
 */
const warnStaleBuild = (files: Map<string, FileCoverage>, cwd: string): void => {
  const stale = findStaleBuildFiles(files)
  if (stale.length === 0) {
    return
  }

  const shown = stale
    .slice(0, 5)
    .map(f => path.relative(cwd, f))
    .join(', ')
  const more = stale.length > 5 ? ` (+${stale.length - 5} more)` : ''
  process.stderr.write(
    `warning: coverage merged ${stale.length} file(s) built from a stale dist (dist/ and src/ disagree): ` +
      `${shown}${more}\n` +
      `         run \`npm run build\` before measuring — the reported percentages are not trustworthy.\n`,
  )
}

/**
 * Prints the text coverage report from the V8 coverage data in opts.tempDir.
 *
 * Must run in the parent of the instrumented process: Node flushes
 * NODE_V8_COVERAGE at process exit, so the child that ran the tests cannot
 * read its own coverage.
 */
export const coverage = async (opts: CoverageOptions): Promise<string> => {
  const files = await buildCoverageMap(opts)

  const { cwd, color, maxCols, print } = opts

  warnStaleBuild(files, cwd)

  return printTextReport(files, { cwd, color, maxCols, print })
}

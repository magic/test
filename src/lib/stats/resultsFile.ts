import path from 'node:path'

import fs from '@magic/fs'
import is from '@magic/types'

/**
 * Env var t.ts sets on the unit.js child: instead of printing the final run
 * summary lines, the child writes the summary numbers to this file so the
 * parent can print them after the coverage report (the report needs the
 * child's V8 coverage data, which is only flushed at child exit).
 */
export const RESULTS_FILE_ENV = 'MAGIC_TEST_RESULTS_FILE'

export interface RunSummary {
  all: number
  pass: number
  /** formatted test-execution duration, e.g. "22.9s" */
  duration: string
  /** formatted total duration incl. discovery, '' when unavailable */
  totalDuration: string
}

/** Writes the run summary as JSON, creating parent directories as needed. */
export const writeRunSummary = async (file: string, summary: RunSummary): Promise<void> => {
  await fs.mkdirp(path.dirname(file))
  await fs.writeFile(file, JSON.stringify(summary))
}

/** Reads a run summary, null when the file is missing, corrupt or partial. */
export const readRunSummary = async (file: string): Promise<RunSummary | null> => {
  try {
    const data: unknown = JSON.parse(await fs.readFile(file, 'utf8'))
    const d = is.objectNative(data) ? (data as Record<string, unknown>) : null
    if (d && is.int(d.all) && is.int(d.pass) && is.string(d.duration)) {
      return {
        all: d.all as number,
        pass: d.pass as number,
        duration: d.duration as string,
        totalDuration: is.string(d.totalDuration) ? (d.totalDuration as string) : '',
      }
    }
    return null
  } catch {
    return null
  }
}

import type { Test } from '#src/types.js'

import log from '@magic/log'

import { warnLazySuite } from '#lib/lazySuite.js'

const captureWarn = <T>(fn: () => T): { result: T; warnings: string[] } => {
  const warnings: string[] = []
  const original = log.warn
  log.warn = (title: string, ...msg: unknown[]): boolean => {
    warnings.push([title, ...msg].map(String).join(' '))
    return true
  }
  try {
    return { result: fn(), warnings }
  } finally {
    log.warn = original
  }
}

export default [
  {
    fn: () => captureWarn(() => warnLazySuite(() => [{ fn: () => 1 }], '/some/file.ts')),
    expect: (v: { result: boolean; warnings: string[] }) =>
      v.result === true &&
      v.warnings.length === 1 &&
      v.warnings[0]!.includes('/some/file.ts') &&
      v.warnings[0]!.includes('export default fn()') &&
      v.warnings[0]!.includes('0 tests'),
    info: 'warnLazySuite warns for a function export, names it and shows the call',
  },
  {
    fn: () => captureWarn(() => warnLazySuite([{ fn: () => 1, expect: 1 }], '/some/file.ts')),
    expect: (v: { result: boolean; warnings: string[] }) =>
      v.result === false && v.warnings.length === 0,
    info: 'warnLazySuite stays silent for real suites',
  },
  {
    fn: () => captureWarn(() => warnLazySuite(undefined, '/some/file.ts')),
    expect: (v: { result: boolean; warnings: string[] }) =>
      v.result === false && v.warnings.length === 0,
    info: 'warnLazySuite stays silent for missing exports',
  },
] satisfies Test[]

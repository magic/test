import type { Test } from '#src/types.js'

import { createError, toImportError } from '#src/lib/importError.js'

export default [
  {
    fn: () => createError('E_TEST_CASE', 'boom'),
    expect: (e: Error & { code?: string }) =>
      e instanceof Error && e.code === 'E_TEST_CASE' && e.message === 'boom',
    info: 'createError attaches the code and message',
  },
  {
    fn: () => toImportError('/some/test.js', new Error('Cannot find module')),
    expect: (e: Error & { cause?: unknown }) =>
      e.message.includes('Failed to import test file: /some/test.js') &&
      e.message.includes('Cannot find module') &&
      e.cause instanceof Error,
    info: 'toImportError wraps the original with the file path and keeps it as cause',
  },
  {
    fn: () => {
      const original = new Error('coded') as Error & { code?: string }
      original.code = 'E_IMPORT'
      const wrapped = toImportError('/f.js', original)
      return [(wrapped as { code?: string }).code, wrapped.message.includes('coded')]
    },
    expect: (v: unknown[]) => v[0] === 'E_IMPORT' && v[1] === true,
    info: 'the original error code propagates to the wrapper',
  },
  {
    fn: () => {
      const wrapped = toImportError('/f.js', 'a string failure')
      return [
        wrapped instanceof Error,
        wrapped.message.includes('a string failure'),
        wrapped.cause instanceof Error,
        (wrapped as { code?: string }).code,
      ]
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === true && v[2] === true && v[3] === undefined,
    info: 'non-Error input becomes an Error cause; no code is invented',
  },
  {
    fn: () => {
      // fresh instances per call — the review's "same Error instance" hazard
      const shared = new Error('shared')
      const a = toImportError('/a.js', shared)
      const b = toImportError('/b.js', shared)
      return a !== b && a.message.includes('/a.js') && b.message.includes('/b.js')
    },
    expect: true,
    info: 'each wrap is a fresh error (no shared-instance prefix duplication)',
  },
] satisfies Test[]

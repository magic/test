import type { TestCase } from '#src/types.js'

import is from '@magic/types'

import { ERRORS, createError } from '#lib/errors.js'

export default [
  // ERRORS object contains expected codes
  {
    fn: () => 'E_EMPTY_SUITE' in ERRORS,
    expect: true,
    info: 'ERRORS contains E_EMPTY_SUITE',
  },
  {
    fn: () => 'E_TEST_NO_FN' in ERRORS,
    expect: true,
    info: 'ERRORS contains E_TEST_NO_FN',
  },
  {
    fn: () => 'E_NO_TESTS' in ERRORS,
    expect: true,
    info: 'ERRORS contains E_NO_TESTS',
  },
  // createError
  {
    fn: () => {
      const err = createError('E_TEST', 'Test error message')
      return err
    },
    expect: is.error,
    info: 'createError returns instanceof Error',
  },
  {
    fn: () => {
      const err = createError('E_TEST', 'Test error message')
      return err.code
    },
    expect: 'E_TEST',
    info: 'createError sets code property',
  },
  {
    fn: () => {
      const err = createError('E_TEST', 'Test error message')
      return err.message
    },
    expect: 'Test error message',
    info: 'createError sets message property',
  },
] satisfies TestCase[]

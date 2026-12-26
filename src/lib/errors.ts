import type { CustomError } from '@magic/error'

export const ERRORS: Record<string, string> = {
  E_EMPTY_SUITE: 'E_EMPTY_SUITE',
  E_RUN_SUITE_UNKNOWN: 'E_RUN_SUITE_UNKNOWN',
  E_BROWSER: 'E_BROWSER',
  E_TEST_NO_FN: 'E_TEST_NO_FN',
  E_TEST_EXPECT: 'E_TEST_EXPECT',
  E_TEST_BEFORE: 'E_TEST_BEFORE',
  E_TEST_BEFORE_EACH: 'E_TEST_BEFORE_EACH',
  E_TEST_AFTER: 'E_TEST_AFTER',
  E_TEST_AFTER_EACH: 'E_TEST_AFTER_EACH',
  E_TEST_FN: 'E_TEST_FN',
  E_NO_TESTS: 'E_NO_TESTS',
  E_IMPORT: 'E_IMPORT',
  E_MAGIC_TEST: 'E_MAGIC_TEST',
}

/**
 * Create an error with a code
 */
export const createError = (code: string, message: string): CustomError => {
  const err = new Error(message) as CustomError
  err.code = code
  return err
}

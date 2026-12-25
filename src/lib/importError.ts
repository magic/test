import type { CustomError } from '@magic/error'
import is from '@magic/types'

/**
 * Create an error with a code
 */
export const createError = (code: string, message: string): CustomError => {
  const err = new Error(message) as CustomError
  err.code = code
  return err
}

/**
 * Format import error with file path and original error.
 *
 * Wraps each file's failure into a fresh error so that several test files
 * rejecting the same broken module don't all carry the SAME Error instance
 * (which would prepend "Failed to import test file: X" once per file).
 */
export const toImportError = (filePath: string, err: unknown): Error => {
  const original = is.error(err) ? err : new Error(String(err))
  const error = new Error(`Failed to import test file: ${filePath}\n${original.message}`)
  // hasOwnProperty, NOT is.ownProp: is.ownProp gates on isObjectNative, which
  // is false for every Error instance — the code would never propagate.
  if (Object.prototype.hasOwnProperty.call(original, 'code')) {
    ;(error as { code?: string }).code = (original as { code?: string }).code
  }
  error.cause = original
  return error
}

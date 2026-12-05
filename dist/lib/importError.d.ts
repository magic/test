import type { CustomError } from '@magic/error';
/**
 * Create an error with a code
 */
export declare const createError: (code: string, message: string) => CustomError;
/**
 * Format import error with file path and original error.
 *
 * Wraps each file's failure into a fresh error so that several test files
 * rejecting the same broken module don't all carry the SAME Error instance
 * (which would prepend "Failed to import test file: X" once per file).
 */
export declare const toImportError: (filePath: string, err: unknown) => Error;

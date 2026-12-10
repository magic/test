import type { CustomError } from '@magic/error';
export declare const ERRORS: Record<string, string>;
/**
 * Create an error with a code
 */
export declare const createError: (code: string, message: string) => CustomError;

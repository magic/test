import is from '@magic/types';
/**
 * Create an error with a code
 */
export const createError = (code, message) => {
    const err = new Error(message);
    err.code = code;
    return err;
};
/**
 * Format import error with file path and original error.
 *
 * Wraps each file's failure into a fresh error so that several test files
 * rejecting the same broken module don't all carry the SAME Error instance
 * (which would prepend "Failed to import test file: X" once per file).
 */
export const toImportError = (filePath, err) => {
    const original = is.error(err) ? err : new Error(String(err));
    const error = new Error(`Failed to import test file: ${filePath}\n${original.message}`);
    // hasOwnProperty, NOT is.ownProp: is.ownProp gates on isObjectNative, which
    // is false for every Error instance — the code would never propagate.
    if (Object.prototype.hasOwnProperty.call(original, 'code')) {
        ;
        error.code = original.code;
    }
    error.cause = original;
    return error;
};
//# sourceMappingURL=importError.js.map
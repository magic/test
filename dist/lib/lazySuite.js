import log from '@magic/log';
import is from '@magic/types';
/**
 * The warning text for a function found where tests are expected. Shared so
 * every runner reports it identically.
 */
export const lazySuiteWarning = (label) => `Lazy test suite "${label}": a function where tests are expected runs 0 tests — ` +
    'call it: `export default fn()` (async generation: `const tests = await fn(); export default tests`)';
/**
 * Neither runner expands a function-valued suite: dynamic test generation
 * belongs at the top level of the module (call the factory, or await it,
 * before exporting). Finding a function where tests are expected means the
 * tests silently never run — warn and show the call instead.
 *
 * Returns true when `value` was a function (and was warned about).
 */
export const warnLazySuite = (value, label) => {
    if (!is.function(value)) {
        return false;
    }
    log.warn(lazySuiteWarning(label));
    return true;
};
//# sourceMappingURL=lazySuite.js.map
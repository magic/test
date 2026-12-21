/**
 * The warning text for a function found where tests are expected. Shared so
 * every runner reports it identically.
 */
export declare const lazySuiteWarning: (label: string) => string;
/**
 * Neither runner expands a function-valued suite: dynamic test generation
 * belongs at the top level of the module (call the factory, or await it,
 * before exporting). Finding a function where tests are expected means the
 * tests silently never run — warn and show the call instead.
 *
 * Returns true when `value` was a function (and was warned about).
 */
export declare const warnLazySuite: (value: unknown, label: string) => boolean;

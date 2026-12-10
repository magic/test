import is from '@magic/types';
/**
 * Type guard: a Suite always carries a `tests` array; a flat TestResult never does.
 */
export const isSuite = (item) => is.objectNative(item) &&
    is.array(item.tests) &&
    is.number(item.pass) &&
    is.number(item.fail) &&
    is.number(item.all);
/**
 * Type guard: a flat TestResult (not a nested suite).
 */
export const isTestResult = (item) => is.objectNative(item) && is.boolean(item.pass) && !isSuite(item);
//# sourceMappingURL=resultGuards.js.map
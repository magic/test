import type { TestResult, Suite } from '../../types.js';
/**
 * Type guard: a Suite always carries a `tests` array; a flat TestResult never does.
 */
export declare const isSuite: (item: unknown) => item is Suite;
/**
 * Type guard: a flat TestResult (not a nested suite).
 */
export declare const isTestResult: (item: unknown) => item is TestResult;

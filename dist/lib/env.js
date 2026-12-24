/**
 * Check if NODE_ENV is set to 'production'
 */
export const isNodeProd = () => process.env.NODE_ENV === 'production';
/**
 * Check if NODE_ENV is set to 'development'
 */
export const isNodeDev = () => process.env.NODE_ENV === 'development';
/**
 * Check if the '-p' argument is present in process.argv
 */
export const isProd = () => process.argv.includes('-p');
/**
 * Check if verbose output is enabled.
 * Set by `t -l/--verbose` via env (the child unit process doesn't inherit argv),
 * with a direct-argv fallback for `node unit.js --verbose`.
 */
export const isVerbose = () => process.env.MAGIC_TEST_VERBOSE === '1' || process.argv.includes('--verbose');
/**
 * Check if failed-only output is enabled.
 * Set by `t --failed-only/--failures-only` via env (the child unit process
 * doesn't inherit argv), with a direct-argv fallback for `node unit.js`.
 * Suppresses per-suite pass lines (and the coverage table): only failing
 * suites and their fail blocks are printed — the output an LLM fixing
 * failures actually needs.
 */
export const isFailedOnly = () => process.env.MAGIC_TEST_FAILED_ONLY === '1' ||
    ['--failed-only', '--failures-only', '--failed', '--fail'].some(flag => process.argv.includes(flag));
/**
 * Get the error length limit from environment variable
 * Returns 0 for no limit (--verbose sets this), undefined if not set.
 * Deliberately NOT influenced by --failed-only: the flag changes output,
 * not behavior — the suite's own truncation tests must stay green under
 * every flag combination. Pass --error-length 0 for untruncated strings.
 */
export const getErrorLength = () => {
    const envVal = process.env.MAGIC_TEST_ERROR_LENGTH;
    if (envVal !== undefined) {
        return parseInt(envVal, 10);
    }
    if (isVerbose()) {
        return 0;
    }
    return undefined;
};
/**
 * Check if slow-test timing output is enabled.
 * Set by `t -s/--slow/--timing` via env (the child unit process doesn't
 * inherit argv), with a direct-argv fallback for `node unit.js --timing`.
 */
export const isTimingEnabled = () => process.env.MAGIC_TEST_TIMING === '1' || process.argv.includes('--timing');
export const env = {
    isNodeProd,
    isNodeDev,
    isProd,
    isVerbose,
    isFailedOnly,
    getErrorLength,
    isTimingEnabled,
};
//# sourceMappingURL=env.js.map
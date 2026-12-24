/**
 * Check if NODE_ENV is set to 'production'
 */
export declare const isNodeProd: () => boolean;
/**
 * Check if NODE_ENV is set to 'development'
 */
export declare const isNodeDev: () => boolean;
/**
 * Check if the '-p' argument is present in process.argv
 */
export declare const isProd: () => boolean;
/**
 * Check if verbose output is enabled.
 * Set by `t -l/--verbose` via env (the child unit process doesn't inherit argv),
 * with a direct-argv fallback for `node unit.js --verbose`.
 */
export declare const isVerbose: () => boolean;
/**
 * Check if failed-only output is enabled.
 * Set by `t --failed-only/--failures-only` via env (the child unit process
 * doesn't inherit argv), with a direct-argv fallback for `node unit.js`.
 * Suppresses per-suite pass lines (and the coverage table): only failing
 * suites and their fail blocks are printed — the output an LLM fixing
 * failures actually needs.
 */
export declare const isFailedOnly: () => boolean;
/**
 * Get the error length limit from environment variable
 * Returns 0 for no limit (--verbose sets this), undefined if not set.
 * Deliberately NOT influenced by --failed-only: the flag changes output,
 * not behavior — the suite's own truncation tests must stay green under
 * every flag combination. Pass --error-length 0 for untruncated strings.
 */
export declare const getErrorLength: () => number | undefined;
/**
 * Check if slow-test timing output is enabled.
 * Set by `t -s/--slow/--timing` via env (the child unit process doesn't
 * inherit argv), with a direct-argv fallback for `node unit.js --timing`.
 */
export declare const isTimingEnabled: () => boolean;
export declare const env: {
    isNodeProd: typeof isNodeProd;
    isNodeDev: typeof isNodeDev;
    isProd: typeof isProd;
    isVerbose: typeof isVerbose;
    isFailedOnly: typeof isFailedOnly;
    getErrorLength: typeof getErrorLength;
    isTimingEnabled: typeof isTimingEnabled;
};

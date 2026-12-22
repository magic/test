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
 * Get the error length limit from environment variable
 * Returns 0 for no limit (--verbose sets this), undefined if not set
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
    getErrorLength: typeof getErrorLength;
    isTimingEnabled: typeof isTimingEnabled;
};

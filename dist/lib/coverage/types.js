/**
 * Types for the local V8 coverage pipeline.
 *
 * Replaces c8 + v8-to-istanbul + istanbul-lib-coverage with a minimal
 * implementation that reads the coverage JSON files Node.js writes to
 * NODE_V8_COVERAGE, remaps them through source maps and renders a text
 * report.
 */
/** The glob t.ts always excludes from the V8 coverage pipeline: .d.ts files
 * are never executed, so they can only appear via the d.ts type-check
 * verdicts (see lib/dts/coverageResults.ts and buildCoverageMap). */
export const DTS_COVERAGE_EXCLUDE = '**/*.d.ts';
//# sourceMappingURL=types.js.map
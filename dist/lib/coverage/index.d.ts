/**
 * Local replacement for c8.
 *
 * Reads the V8 coverage JSON files Node.js writes to NODE_V8_COVERAGE,
 * merges them, remaps them through the source maps Node cached in the
 * same files and prints a text report. No external dependencies.
 */
import type { CoverageOptions, FileCoverage } from './types.js';
/**
 * Builds the merged Istanbul-style coverage map from the V8 coverage data in
 * tempDir (one FileCoverage per reportable original file).
 */
export declare const buildCoverageMap: (opts: CoverageOptions) => Promise<Map<string, FileCoverage>>;
/**
 * Finds files whose coverage was assembled from two DIFFERENT compilations of
 * the same source.
 *
 * The same source file under src/ routinely arrives twice:
 *   1. loaded directly by the tests through the project TS loader, and
 *   2. as the compiled file under dist/ (the runner itself executes from
 *      dist), remapped back onto the original src path through its source map.
 *
 * `mergeFileCoverage` matches entries by position, so when the two compilations
 * agree the merge collapses them into one entry. When `dist` is stale — built
 * from an older `src` — the remapped positions are offset, positions no longer
 * match, and the merge emits BOTH: one function name appears at two nearby
 * lines, one with a `0` count and one with real hits.
 *
 * That corrupts the report in two directions at once:
 *   - the function metric is understated (phantom zeros count as uncovered),
 *   - the statement/branch metrics are overstated, because the stale offsets
 *     land on unrelated statements and mark them covered.
 *
 * Heuristic, deliberately narrow. Repeated function names are NORMAL and must
 * not be reported — a test file is full of `{ fn: ... }` properties, classes
 * share V8's synthetic `<instance_members_initializer>`, and two unrelated
 * helpers can be called the same thing. What distinguishes the stale-build
 * case is that the two entries are within a few lines of each other (the drift
 * is small) and exactly one of them is never hit. Anything outside that shape
 * is left alone: a false "your build is stale" warning is worse than none.
 */
export declare const findStaleBuildFiles: (files: Map<string, FileCoverage>) => string[];

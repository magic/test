export { analyzeDts } from './analyzeDts.js'
export type { DtsAnalysis, DtsSymbol, ProbeLine } from './analyzeDts.js'
export { collectDtsFiles } from './collectDtsFiles.js'
export {
  checkDtsFile,
  clearDtsCheckCache,
  buildProbe,
  summarizeErrors,
  PROBE_FILE_NAME,
} from './typeCheckDts.js'
export type { DtsCheckResult, SymbolResult, FormattedError } from './typeCheckDts.js'
export { buildDtsTestSuites, DTS_SUITE_PREFIX } from './buildDtsTests.js'
export {
  DTS_COVERAGE_FILE_ENV,
  readDtsCoverageResults,
  writeDtsCoverageResults,
  dtsFileCoverage,
  countLines,
} from './coverageResults.js'
export type { DtsCoverageEntry } from './coverageResults.js'

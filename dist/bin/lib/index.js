import { maybeInjectMagic } from './maybeInjectMagic.js'
import {
  collectRecursive as collectRecursiveFn,
  getCollectionErrors,
  getConcurrencyLimit,
  readTestPaths as readTestPathsFn,
  resetCollectionErrors,
  resetVisitedDirs,
} from './readRecursive.js'
export {
  resetVisitedDirs,
  maybeInjectMagic,
  collectRecursiveFn as collectRecursive,
  resetCollectionErrors,
  getCollectionErrors,
  getConcurrencyLimit,
}
// Re-export with explicit type for the progress callback parameter
export const readTestPaths = readTestPathsFn
//# sourceMappingURL=index.js.map

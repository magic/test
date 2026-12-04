import { maybeInjectMagic } from './maybeInjectMagic.js'
import {
  readRecursive as readRecursiveFn,
  readTestPaths as readTestPathsFn,
  resetVisitedDirs,
} from './readRecursive.js'
export { resetVisitedDirs, maybeInjectMagic }
// Re-export with explicit type for the progress callback parameter
export const readRecursive = readRecursiveFn
export const readTestPaths = readTestPathsFn
//# sourceMappingURL=index.js.map

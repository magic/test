import { maybeInjectMagic } from './maybeInjectMagic.js'
import {
  readRecursive as readRecursiveFn,
  readTestPaths as readTestPathsFn,
  resetVisitedDirs,
} from './readRecursive.js'

export { resetVisitedDirs, maybeInjectMagic }

// Re-export with explicit type for the progress callback parameter
export const readRecursive: typeof readRecursiveFn = readRecursiveFn
export const readTestPaths: typeof readTestPathsFn = readTestPathsFn

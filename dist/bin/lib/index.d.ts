import { maybeInjectMagic } from './maybeInjectMagic.js'
import {
  readRecursive as readRecursiveFn,
  readTestPaths as readTestPathsFn,
  resetVisitedDirs,
} from './readRecursive.js'
export { resetVisitedDirs, maybeInjectMagic }
export declare const readRecursive: typeof readRecursiveFn
export declare const readTestPaths: typeof readTestPathsFn

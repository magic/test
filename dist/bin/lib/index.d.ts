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
export declare const readTestPaths: typeof readTestPathsFn

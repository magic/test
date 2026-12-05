import type { TestResult } from '../../types.js'

import is from '@magic/types'

/**
 * Type guard to check if a value is a TestResult.
 */
export const isDetailedTestResult = (obj: unknown): obj is TestResult =>
  is.objectNative(obj) &&
  'result' in obj &&
  'expString' in obj &&
  'msg' in obj &&
  'pass' in obj &&
  'key' in obj

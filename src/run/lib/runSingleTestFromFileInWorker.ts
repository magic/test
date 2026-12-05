import type { WrappedTest, TestResult } from '../../types.js'

import is from '@magic/types'

import { getTestKey } from '../../lib/index.js'
import { createFailResult } from './createFailResult.js'
import { hasTestProperties } from './hasTestProperties.js'
import { runSingleTestInWorker } from './runSingleTestInWorker.js'

export const runSingleTestFromFileInWorker = async (
  tests: unknown,
  testIndex: number,
  testPkg: string,
  testParent: string,
  testName: string,
): Promise<TestResult> => {
  let test: WrappedTest | undefined

  // Handle array format: [...]
  if (is.array(tests)) {
    const arr = tests as unknown[]
    const candidate = arr[testIndex]
    if (candidate != null && hasTestProperties(candidate)) {
      test = candidate
    }
  } else if (is.objectNative(tests) && 'tests' in tests) {
    const obj = tests as Record<string, unknown>
    if (is.array(obj.tests)) {
      const candidate = obj.tests[testIndex]
      if (candidate != null && hasTestProperties(candidate)) {
        test = candidate
      }
    }
  } else if (hasTestProperties(tests)) {
    test = tests
  }

  if (!test) {
    return createFailResult({
      name: testName,
      parent: testParent || '',
      pkg: testPkg,
    })
  }

  const enriched = {
    ...test,
    name: test.name || testName,
    parent: test.parent || testParent,
    pkg: test.pkg || testPkg,
  }

  const key = getTestKey(testPkg, testParent, testName)
  return runSingleTestInWorker(enriched, key, testPkg, testParent, testName)
}

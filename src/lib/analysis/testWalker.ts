import type { TestCollection, TestObject, WrappedTest } from '../../types.js'

import is from '@magic/types'

interface WalkableTest {
  before?: unknown
  after?: unknown
  fn?: unknown
  tests?: unknown
  beforeEach?: unknown
  afterEach?: unknown
  beforeAll?: unknown
  afterAll?: unknown
  nested?: unknown
  __isolate?: unknown
}

/**
 * Walk test structure recursively, calling visitor on each test.
 * Return true from visitor to stop walking (early exit).
 */
export const walkTests = (
  tests: TestCollection | TestObject | WrappedTest[],
  visitor: (test: WalkableTest) => boolean | void,
): boolean => {
  if (!tests) {
    return false
  }

  // Handle arrays
  if (is.array(tests)) {
    return (tests as WrappedTest[]).some(test => {
      if (visitor(test as WalkableTest) === true) {
        return true
      }
      if ((test as WalkableTest).tests) {
        return walkTests((test as WalkableTest).tests as TestCollection, visitor)
      }
      return false
    })
  }

  // Handle objects
  if (is.objectNative(tests)) {
    const obj = tests as WalkableTest

    // Visit top-level hooks
    if (visitor(obj) === true) {
      return true
    }

    // Recurse into nested collections
    if (obj.tests) {
      if (walkTests(obj.tests as TestCollection, visitor)) {
        return true
      }
    }
    if (obj.nested) {
      if (walkTests(obj.nested as TestCollection, visitor)) {
        return true
      }
    }

    // Treat other keys as nested suites — same keys runTestObject runs
    // (every key except beforeAll/afterAll/fn/tests). The walker used to
    // skip ALL siblings whenever `tests`/`nested` was present, so isolation
    // analysis never saw object-style suites mixed with a `tests` key
    // (OPEN_ISSUES §7 P1.6).
    for (const [key, value] of Object.entries(tests)) {
      if (key === 'beforeAll' || key === 'afterAll' || key === 'fn') {
        continue
      }
      if (key === 'tests' || key === 'nested') {
        continue // recursed into above
      }
      if (is.function(value)) {
        continue // hooks handled by visitor
      }
      if (walkTests(value as TestCollection, visitor)) {
        return true
      }
    }
  }

  return false
}

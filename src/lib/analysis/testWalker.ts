import is from '@magic/types'

import { isArr, isObj } from '../guards.js'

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
  // `unknown` on purpose: the walker recurses into arbitrary nested values
  // of a collection (suite keys, `tests`, `nested`) — malformed ones simply
  // match neither branch.
  tests: unknown,
  visitor: (test: WalkableTest) => boolean | void,
): boolean => {
  if (!tests) {
    return false
  }

  // Handle arrays
  if (isArr(tests)) {
    return tests.some(test => {
      // Visitor contract: a loose node. Primitives pass through as-is
      // (visitors guard their field reads), hence the claim.
      if (visitor(test as WalkableTest) === true) {
        return true
      }
      if (isObj(test) && test.tests) {
        return walkTests(test.tests, visitor)
      }
      return false
    })
  }

  // Handle objects
  if (is.objectNative(tests)) {
    const obj: WalkableTest = tests

    // Visit top-level hooks
    if (visitor(obj) === true) {
      return true
    }

    // Recurse into nested collections
    if (obj.tests) {
      if (walkTests(obj.tests, visitor)) {
        return true
      }
    }
    if (obj.nested) {
      if (walkTests(obj.nested, visitor)) {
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
      if (walkTests(value, visitor)) {
        return true
      }
    }
  }

  return false
}

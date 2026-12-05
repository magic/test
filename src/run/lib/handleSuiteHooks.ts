import type { TestCollection, CleanupResult, CleanupFunction } from '../../types.js'

import is from '@magic/types'

/**
 * Handle suite-level beforeAll and afterAll hooks
 */
export const handleSuiteHooks = async (tests: TestCollection): Promise<CleanupResult> => {
  let afterAllCleanup: CleanupFunction = () => {}

  if (is.object(tests) && !is.arr(tests) && 'beforeAll' in tests && is.function(tests.beforeAll)) {
    const beforeResult = await tests.beforeAll()
    if (is.function(beforeResult)) {
      afterAllCleanup = beforeResult as CleanupFunction
    }
  }

  return { afterAllCleanup }
}

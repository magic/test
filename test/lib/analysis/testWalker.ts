import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import { walkTests } from '#src/lib/analysis/testWalker.js'

interface Visited {
  infos: string[]
}

const collect = (tests: Parameters<typeof walkTests>[0]): Visited => {
  const visited: Visited = { infos: [] }
  walkTests(tests, test => {
    const info = (test as { info?: unknown }).info
    if (typeof info === 'string') {
      visited.infos.push(info)
    }
    return false
  })
  return visited
}

/**
 * walkTests must see the same structure runTestObject runs (OPEN_ISSUES §7
 * P1.6): every key of an object-style suite except beforeAll/afterAll/fn is
 * a suite. The walker used to skip ALL siblings whenever a `tests`/`nested`
 * key was present, so isolation analysis never saw object-style suites
 * mixed with a `tests` key.
 */
export default [
  {
    fn: () =>
      collect({
        tests: [{ info: 'in-tests' }],
        sibling: [{ info: 'in-sibling' }],
        beforeAll: () => undefined,
      }),
    expect: has.properties({
      infos: has.includes('in-tests', 'in-sibling'),
    }),
    info: 'REGRESSION (P1.6): siblings of a `tests` key are walked too — before the fix the sibling suite was invisible to isolation analysis',
  },
  {
    fn: () =>
      collect({
        alpha: [{ info: 'a' }],
        beta: [{ info: 'b' }],
      }),
    expect: has.properties({
      infos: has.includes('a', 'b'),
    }),
    info: 'plain object-style suites (no tests/nested key) keep walking every non-hook key',
  },
  {
    fn: () => {
      const visited: Visited = { infos: [] }
      const stopped = walkTests(
        [{ info: 'first' }, { info: 'second' }],
        test => {
          visited.infos.push((test as { info: string }).info)
          return visited.infos.length === 1
        },
      )
      return { stopped, infos: visited.infos }
    },
    expect: has.properties({
      stopped: true,
      infos: has.includes('first'),
    }),
    info: 'visitor returning true still short-circuits the walk (early exit)',
  },
] satisfies Test[]
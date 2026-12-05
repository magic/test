import { isDetailedTestResult } from '#lib/stats/isDetailedTestResult.js'

export default [
  {
    fn: () =>
      isDetailedTestResult({
        pass: true,
        result: 'x',
        expString: 'y',
        key: 'z',
        msg: 'a',
        info: 'b',
      }),
    expect: true,
    info: 'returns true for valid TestResult',
  },
  {
    fn: () => isDetailedTestResult({}),
    expect: false,
    info: 'returns false for empty object',
  },
  {
    fn: () => isDetailedTestResult({ pass: true }),
    expect: false,
    info: 'returns false for missing required fields',
  },
  {
    fn: () => isDetailedTestResult(null),
    expect: false,
    info: 'returns false for null',
  },
  {
    fn: () => isDetailedTestResult(undefined),
    expect: false,
    info: 'returns false for undefined',
  },
]

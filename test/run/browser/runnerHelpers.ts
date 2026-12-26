import {
  normalizeResults,
  runBrowserFiles,
  synthesizeFailure,
  toSuite,
} from '#src/run/browser/runner.js'

const FILE = '/some/test.ts'

export default [
  {
    fn: async () => {
      const outcome = await runBrowserFiles([])
      return (
        outcome.suites.length === 0 &&
        outcome.results.length === 0 &&
        outcome.skipped === false &&
        outcome.error === undefined
      )
    },
    expect: true,
    info: 'no files: empty outcome, no browser launch',
  },
  {
    fn: () => {
      // JSON.stringify drops undefined-valued keys; the round-tripped result
      // must still carry EVERY TestResult key (reporting guards on `in`).
      const raw = JSON.parse('[{"msg":"m","pass":false,"name":"n","key":"k"}]')
      const [r] = normalizeResults(raw, FILE)
      if (!r) return false
      return (
        'expString' in r &&
        'expect' in r &&
        'result' in r &&
        'info' in r &&
        'duration' in r &&
        r.pkg === FILE &&
        r.parent === FILE &&
        r.pass === false
      )
    },
    expect: true,
    info: 'normalizeResults: re-materializes dropped keys, defaults pkg/parent',
  },
  {
    fn: () => {
      const results = [
        { pass: true },
        { pass: false },
        { pass: true },
      ].map(r => ({ ...r }) as never)
      const suite = toSuite(FILE, results, 42)
      return (
        suite.name === FILE &&
        suite.parent === FILE &&
        suite.pkg === FILE &&
        suite.pass === 2 &&
        suite.fail === 1 &&
        suite.all === 3 &&
        suite.duration === '42ms'
      )
    },
    expect: true,
    info: 'toSuite: counts pass/fail/all from flat results',
  },
  {
    fn: () => {
      const r = synthesizeFailure(FILE, 'boom')
      return (
        r.pass === false &&
        r.key === FILE &&
        r.pkg === FILE &&
        r.parent === FILE &&
        String(r.result).includes('boom') &&
        'expString' in r &&
        'expect' in r
      )
    },
    expect: true,
    info: 'synthesizeFailure: accounted-for failing result with all keys',
  },
]
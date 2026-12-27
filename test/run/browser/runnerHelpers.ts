import {
  normalizeResults,
  runBrowserFiles,
  runPool,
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
      if (!r) {
        return false
      }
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
      const results = [{ pass: true }, { pass: false }, { pass: true }].map(
        r => ({ ...r }) as never,
      )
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
  {
    fn: async () => {
      // runPool: input-order results, concurrency cap respected, empty input
      const order: number[] = []
      let inFlight = 0
      let maxInFlight = 0
      const items = [1, 2, 3, 4, 5, 6]
      const out = await runPool(items, 2, async n => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        order.push(n)
        await new Promise(r => setTimeout(r, 10))
        inFlight--
        return n * 10
      })
      const empty = await runPool([], 4, async () => 1)
      return (
        out.join(',') === '10,20,30,40,50,60' &&
        order.join(',') === '1,2,3,4,5,6' &&
        maxInFlight <= 2 &&
        empty.length === 0
      )
    },
    expect: true,
    info: 'runPool: ordered results, capped concurrency, empty input safe',
  },
]

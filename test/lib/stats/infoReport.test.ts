import type { Suite, TestResult } from '#src/types.js'
import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import { info, printSuite, printSlowTests } from '#lib/stats/info.js'
import { RESULTS_FILE_ENV } from '#lib/stats/resultsFile.js'
import { createStore } from '#lib/store.js'

/** a detailed test result, as produced by the runner */
const result = (over: Partial<TestResult> = {}): TestResult =>
  ({
    pass: true,
    result: 'x',
    expString: 'x',
    msg: 'fn',
    key: 'suite',
    name: 'suite',
    duration: 1,
    ...over,
  }) as TestResult

const suite = (over: Partial<Suite> = {}): Suite =>
  ({
    name: 'suite',
    parent: '',
    pkg: '',
    pass: 0,
    fail: 0,
    all: 0,
    tests: [],
    ...over,
  }) as Suite

/**
 * Runs fn with console.log/info/warn/error captured. The capture is
 * process-wide, so the tests using it are isolated in a worker (see the
 * `before` hook below) and serialized through this chain.
 */
let chain: Promise<unknown> = Promise.resolve()
const lock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

const capture = async (fn: () => void | Promise<void>): Promise<string[]> => {
  const originals = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
  }
  const lines: string[] = []
  const push = (...args: unknown[]): void => {
    lines.push(args.map(String).join(' '))
  }
  console.log = push as typeof console.log
  console.info = push as typeof console.info
  console.warn = push as typeof console.warn
  console.error = push as typeof console.error
  try {
    await fn()
  } finally {
    Object.assign(console, originals)
  }
  return lines
}

const storeWith = (
  results: Record<string, { all: number; pass: number }>,
): ReturnType<typeof createStore> => {
  const store = createStore()
  store.set({ results })
  return store
}

/**
 * Set an env var for the duration of a block; call the return value to
 * restore the previous one. Blind deletes would wipe runner-set values
 * (e.g. MAGIC_TEST_FAILED_ONLY when the suite itself runs --failed-only).
 */
const withEnv = (key: string, value: string): (() => void) => {
  const saved = process.env[key]
  process.env[key] = value
  return () => {
    if (saved === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved
    }
  }
}

export default [
  // isolates the console-capturing tests below in their own worker
  {
    before: () => {
      void process.env
      return () => undefined
    },
    fn: () => true,
    expect: true,
    info: 'this file runs isolated so console capture cannot leak',
  },
  {
    fn: () =>
      lock(async () => {
        const lines = await capture(() => {
          printSuite(
            suite({
              name: 'mySuite',
              duration: '1.5s',
              tests: [
                result({ key: 'mySuite', pass: true, result: 'a', expString: 'a' }),
                result({
                  key: 'mySuite',
                  pass: false,
                  result: 'b',
                  expString: 'c',
                  info: 'the failing one',
                }),
                // a different key is skipped
                result({ key: 'other', pass: false }),
                // not a detailed test result: skipped
                { fn: () => 1 } as never,
              ],
            }),
            { mySuite: { all: 2, pass: 1 } },
          )
        })
        const text = lines.join('\n')
        return {
          hasHeader: text.includes('--- mySuite, Pass: 1/2'),
          hasFail: text.includes('* fail:'),
          hasInfo: text.includes('the failing one'),
          hasGot: text.includes('"b"'),
          hasSummary: text.includes('mySuite => Pass: 1/2'),
          noPassLine: !text.includes('* pass:'),
        }
      }),
    expect: has.properties({
      hasHeader: true,
      hasFail: true,
      hasInfo: true,
      hasGot: true,
      hasSummary: true,
      noPassLine: true,
    }),
    info: 'printSuite prints the header, the failing test lines and the summary',
  },
  {
    fn: () =>
      lock(async () => {
        const lines = await capture(() => {
          printSuite(
            suite({
              name: '/lib/zip.ts',
              duration: '1ms',
              tests: [
                // nested (object-style) result: dotted key under the suite
                result({
                  key: '/lib/zip.ts.renderRecordPng',
                  pass: false,
                  result: 'b',
                  expString: 'c',
                  msg: 'nested fn',
                  info: 'the nested failing one',
                }),
                // a foreign suite's result stays filtered out
                result({ key: '/other.ts.x', pass: false, result: 'q', expString: 'r' }),
              ],
            }),
            { '/lib/zip.ts': { all: 1, pass: 0 } },
          )
        })
        const text = lines.join('\n')
        return {
          hasFail: text.includes('* fail:'),
          hasDottedKey: text.includes('/lib/zip.ts.renderRecordPng'),
          hasGot: text.includes('"b"'),
          hasWanted: text.includes('"c"'),
          hasInfo: text.includes('the nested failing one'),
          noForeign: !text.includes('/other.ts.x') && !text.includes('"q"'),
        }
      }),
    expect: has.properties({
      hasFail: true,
      hasDottedKey: true,
      hasGot: true,
      hasWanted: true,
      hasInfo: true,
      noForeign: true,
    }),
    info: 'printSuite prints details for nested (object-style) test keys',
  },
  {
    fn: () =>
      lock(async () => {
        const restoreVerbose = withEnv('MAGIC_TEST_VERBOSE', '1')
        try {
          const lines = await capture(() => {
            printSuite(
              suite({
                name: '/lib/zip.ts',
                duration: '1ms',
                tests: [
                  result({
                    key: '/lib/zip.ts.renderRecordPng',
                    pass: true,
                    result: 1,
                    expString: 1,
                  }),
                ],
              }),
              { '/lib/zip.ts': { all: 1, pass: 1 } },
            )
          })
          return lines.join('\n').includes('* pass:')
        } finally {
          restoreVerbose()
        }
      }),
    expect: true,
    info: 'verbose mode prints pass lines for nested keys too',
  },
  {
    fn: () =>
      lock(async () => {
        const lines = await capture(() => {
          // a suite without tests prints nothing
          printSuite(suite({ name: 'empty', tests: undefined as never }), {})
          // useLogging false suppresses the summary line
          printSuite(
            suite({ name: 'quiet', duration: '2ms', tests: [result({ key: 'quiet' })] }),
            { quiet: { all: 1, pass: 1 } },
            false,
          )
        })
        return {
          emptyIsSilent: lines.filter(l => l.includes('empty')).length === 0,
          noSummary: lines.filter(l => l.includes('=> Pass:')).length === 0,
        }
      }),
    expect: has.properties({ emptyIsSilent: true, noSummary: true }),
    info: 'printSuite skips suites without tests and honours useLogging=false',
  },
  {
    fn: () =>
      lock(async () => {
        // The runner's own flags leak into the test process: --fail sets
        // MAGIC_TEST_FAILED_ONLY=*** (which suppresses the 100%-pass
        // summary line the quiet phase asserts on) and --verbose would add
        // pass lines to it. Pin both to the defaults for the duration — the
        // quiet/verbose contrast IS the test.
        const restoreFailedOnly = withEnv('MAGIC_TEST_FAILED_ONLY', '0')
        const restoreQuietVerbose = withEnv('MAGIC_TEST_VERBOSE', '0')
        try {
          const quietLines = await capture(() => {
            printSuite(
              suite({
                name: 'verboseSuite',
                duration: '3ms',
                tests: [result({ key: 'verboseSuite', pass: true, result: 1, expString: 1 })],
              }),
              { verboseSuite: { all: 1, pass: 1 } },
            )
          })
          const quiet = quietLines.join('\n')
          const restoreVerbose = withEnv('MAGIC_TEST_VERBOSE', '1')
          try {
            const verboseLines = await capture(() => {
              printSuite(
                suite({
                  name: 'verboseSuite',
                  duration: '3ms',
                  tests: [result({ key: 'verboseSuite', pass: true, result: 1, expString: 1 })],
                }),
                { verboseSuite: { all: 1, pass: 1 } },
              )
            })
            const verbose = verboseLines.join('\n')
            return {
              // 100% passing and not verbose: no header
              quietHasHeader: quiet.includes('--- verboseSuite'),
              quietHasSummary: quiet.includes('verboseSuite => Pass: 1/1'),
              verboseHasHeader: verbose.includes('--- verboseSuite'),
              verboseHasPassLine: verbose.includes('* pass:'),
            }
          } finally {
            restoreVerbose()
          }
        } finally {
          restoreQuietVerbose()
          restoreFailedOnly()
        }
      }),
    expect: has.properties({
      quietHasHeader: false,
      quietHasSummary: true,
      verboseHasHeader: true,
      verboseHasPassLine: true,
    }),
    info: 'verbose mode prints the per-test pass lines',
  },
  {
    fn: () =>
      lock(async () => {
        // a suite with all tests passing prints no header
        const allPass = await capture(async () => {
          await info(
            [suite({ name: 'ok', tests: [result({ key: 'ok' })] })],
            storeWith({ ok: { all: 3, pass: 3 } }),
            false,
          )
        })
        // undefined / nameless entries are skipped
        const skipped = await capture(async () => {
          await info(
            [undefined, null, suite({ name: undefined as never })] as never,
            storeWith({}),
            false,
          )
        })
        return {
          noHeaderForAllPass: allPass.filter(l => l.includes('---')).length === 0,
          skipsBrokenSuites: skipped.filter(l => l.includes('---')).length === 0,
        }
      }),
    expect: has.properties({ noHeaderForAllPass: true, skipsBrokenSuites: true }),
    info: 'info prints no header for fully passing suites and skips broken entries',
  },
  {
    // §1.2 self-test (OPEN_ISSUES.md): a FAILING slow test must appear in the
    // -s report. The original bug: timed-out/failed tests were the slowest
    // thing in any run yet invisible to the report. runTestCore stamps
    // `duration` on every result (pass or fail) — this pins that contract.
    fn: () =>
      lock(async () => {
        const restoreTiming = withEnv('MAGIC_TEST_TIMING', '1')
        try {
          const lines = await capture(async () => {
            printSlowTests(
              [
                suite({
                  name: 'mixed',
                  tests: [
                    result({ key: 'mixed', name: 'slowPass', duration: 2_000, info: 'slow pass' }),
                    result({
                      key: 'mixed',
                      name: 'slowFail',
                      pass: false,
                      duration: 30_000,
                      info: 'timed out',
                    }),
                  ],
                }),
              ] as never,
              2,
            )
          })
          const text = lines.join('\n')
          return {
            listsSlowPass: text.includes('slow pass'),
            listsSlowFail: text.includes('timed out'),
            hasFailColor: /30\.00s/.test(text),
          }
        } finally {
          restoreTiming()
        }
      }),
    expect: has.properties({ listsSlowPass: true, listsSlowFail: true, hasFailColor: true }),
    info: 'the -s slow report lists FAILING slow tests too (a 30s timeout IS a slow test)',
  },
  {
    fn: () =>
      lock(async () => {
        const oldResultsFile = process.env[RESULTS_FILE_ENV]
        delete process.env[RESULTS_FILE_ENV]
        const restoreTiming = withEnv('MAGIC_TEST_TIMING', '1')
        try {
          const lines = await capture(async () => {
            await info(
              [
                suite({
                  name: 'slow',
                  tests: [
                    result({ key: 'slow', name: 'slow', duration: 6_000, info: 'a slow one' }),
                    result({ key: 'slow', name: 'slow', duration: 900 }),
                    result({ key: 'slow', name: 'slow', duration: 10 }),
                  ],
                }),
                // nested suite: the walker descends into `tests`
                {
                  name: 'parent',
                  tests: [
                    {
                      name: 'child',
                      tests: [result({ key: 'child', name: 'child', duration: 1_500 })],
                    },
                  ],
                } as never,
                // non-object entries are ignored
                'nope',
                null,
              ] as never,
              storeWith({ __PACKAGE_ROOT__: { all: 5, pass: 5 }, slow: { all: 3, pass: 3 } }),
            )
          })
          const text = lines.join('\n')
          return {
            hasSlowHeader: text.includes('Slowest Tests'),
            listsSlow: text.includes('slow') && text.includes('a slow one'),
            listsNested: text.includes('child'),
            omitsFast: !text.includes(' 10ms'.padStart(9)),
            showing: /Showing \d+ slowest of \d+ tests/.test(text),
            hasTotal: text.includes('Ran 5 tests in'),
          }
        } finally {
          restoreTiming()
          if (oldResultsFile !== undefined) {
            process.env[RESULTS_FILE_ENV] = oldResultsFile
          }
        }
      }),
    expect: has.properties({
      hasSlowHeader: true,
      listsSlow: true,
      listsNested: true,
      showing: true,
      hasTotal: true,
    }),
    info: 'the --timing slow-test report walks nested suites and lists the slowest tests',
  },
  {
    fn: () =>
      lock(async () => {
        const oldResultsFile = process.env[RESULTS_FILE_ENV]
        delete process.env[RESULTS_FILE_ENV]
        const lines = await capture(async () => {
          await info(
            [suite({ name: 'fast', tests: [result({ key: 'fast', duration: 1 })] })],
            storeWith({ __PACKAGE_ROOT__: { all: 1, pass: 0 } }),
          )
        })
        if (oldResultsFile !== undefined) {
          process.env[RESULTS_FILE_ENV] = oldResultsFile
        }
        const text = lines.join('\n')
        return {
          noSlowReport: !text.includes('Slowest Tests'),
          hasRunLine: text.includes('Ran 1 tests in'),
        }
      }),
    expect: has.properties({ noSlowReport: true, hasRunLine: true }),
    info: 'without --timing no slow-test report is printed',
  },
  {
    fn: () =>
      lock(async () => {
        const restoreFailed = withEnv('MAGIC_TEST_FAILED_ONLY', '1')
        try {
          const passLines = await capture(() => {
            printSuite(
              suite({
                name: 'passing',
                duration: '1ms',
                tests: [result({ key: 'passing', pass: true, result: 1, expString: 1 })],
              }),
              { passing: { all: 1, pass: 1 } },
            )
          })
          const failLines = await capture(() => {
            printSuite(
              suite({
                name: 'failing',
                duration: '2ms',
                tests: [
                  result({
                    key: 'failing',
                    pass: false,
                    result: 'b',
                    expString: 'c',
                    info: 'the broken one',
                  }),
                ],
              }),
              { failing: { all: 1, pass: 0 } },
            )
          })
          const passText = passLines.join('\n')
          const failText = failLines.join('\n')
          return {
            noSummaryForPassing: !passText.includes('=> Pass:'),
            noHeaderForPassing: !passText.includes('--- passing'),
            keepsFailBlock: failText.includes('* fail:') && failText.includes('the broken one'),
            keepsSummaryForFailing: failText.includes('failing => Pass: 0/1'),
            keepsHeaderForFailing: failText.includes('--- failing, Pass: 0/1'),
          }
        } finally {
          restoreFailed()
        }
      }),
    expect: has.properties({
      noSummaryForPassing: true,
      noHeaderForPassing: true,
      keepsFailBlock: true,
      keepsSummaryForFailing: true,
      keepsHeaderForFailing: true,
    }),
    info: '--failed-only hides passing-suite lines but keeps fail blocks and failing summaries',
  },
  {
    fn: () =>
      lock(async () => {
        const oldResultsFile = process.env[RESULTS_FILE_ENV]
        delete process.env[RESULTS_FILE_ENV]
        const restoreFailed = withEnv('MAGIC_TEST_FAILED_ONLY', '1')
        try {
          const lines = await capture(async () => {
            await info(
              [
                suite({ name: 'ok', tests: [result({ key: 'ok' })] }),
                suite({
                  name: 'bad',
                  tests: [result({ key: 'bad', pass: false, result: 'x', expString: 'y' })],
                }),
              ],
              storeWith({
                __PACKAGE_ROOT__: { all: 2, pass: 1 },
                ok: { all: 1, pass: 1 },
                bad: { all: 1, pass: 0 },
              }),
            )
          })
          const text = lines.join('\n')
          return {
            noOkSummary: !text.includes('ok => Pass:'),
            keepsBadSummary: text.includes('bad => Pass: 0/1'),
            keepsFailDetail: text.includes('* fail:'),
            keepsRunLine: text.includes('Ran 2 tests in'),
          }
        } finally {
          restoreFailed()
          if (oldResultsFile !== undefined) {
            process.env[RESULTS_FILE_ENV] = oldResultsFile
          }
        }
      }),
    expect: has.properties({
      noOkSummary: true,
      keepsBadSummary: true,
      keepsFailDetail: true,
      keepsRunLine: true,
    }),
    info: 'info under --failed-only drops passing-suite summaries, keeps failures and the run line',
  },
] satisfies Test[]

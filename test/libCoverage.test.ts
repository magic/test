import * as lib from '#src/index.js'
import { is, has } from '#src/index.js'

export default [
  {
    fn: () => lib.env.isNodeProd(),
    expect: false,
    info: 'isNodeProd returns false when NODE_ENV is test',
  },
  {
    fn: () => lib.env.isNodeDev(),
    expect: false,
    info: 'isNodeDev returns false when NODE_ENV is test',
  },
  {
    fn: () => lib.env.isProd(),
    expect: false,
    info: 'isProd returns false when -p not present',
  },
  {
    fn: () => lib.env.isVerbose(),
    expect: false,
    info: 'isVerbose returns false when verbose not enabled',
  },
  {
    fn: () => lib.env.getErrorLength(),
    expect: undefined,
    info: 'getErrorLength returns undefined when not set',
  },
  {
    // The run's own -s/--timing flag sets MAGIC_TEST_TIMING (t.ts) and/or
    // argv for this process, so save+clear both and restore: the assertion
    // must hold independent of how the suite itself was launched. The
    // process.* mutation also routes this test to an isolated worker.
    before: () => {
      const envOld = process.env.MAGIC_TEST_TIMING
      const argvOld = process.argv.slice()
      delete process.env.MAGIC_TEST_TIMING
      process.argv = process.argv.filter(a => a !== '--timing' && a !== '--slow' && a !== '-s')
      return () => {
        if (envOld === undefined) {
          delete process.env.MAGIC_TEST_TIMING
        } else {
          process.env.MAGIC_TEST_TIMING = envOld
        }
        process.argv = argvOld
      }
    },
    fn: () => lib.env.isTimingEnabled(),
    expect: false,
    info: 'isTimingEnabled returns false when timing not enabled',
  },
  {
    fn: () => lib.ERRORS.E_EMPTY_SUITE,
    expect: 'E_EMPTY_SUITE',
    info: 'ERRORS.E_EMPTY_SUITE constant exists',
  },
  {
    fn: () => lib.createError('E_TEST_NO_FN', 'test fn'),
    expect: [is.error, has.property('code', 'E_TEST_NO_FN')],
    info: 'createError returns an error with the given code',
  },
  {
    fn: () => lib.version({}, {}),
    expect: is.arr,
    info: 'version returns an array (empty for empty lib and spec)',
  },
]

import * as lib from '#src/index.js'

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
    fn: () => lib.createError('E_TEST_NO_FN', new Error('test fn')),
    expect: lib.createError,
    info: 'createError is a function',
  },
  {
    fn: () => lib.version(),
    expect: [],
    info: 'version returns array (empty when called without args)',
  },
]

import * as lib from '#src/index.js'

const origEnv = process.env.NODE_ENV
const origArgv = process.argv.slice()

export default [
  {
    before: () => {
      process.env.NODE_ENV = 'production'
      return () => {
        process.env.NODE_ENV = origEnv
      }
    },
    fn: () => lib.env.isNodeProd(),
    expect: true,
    info: 'isNodeProd true when NODE_ENV=production',
  },
  {
    before: () => {
      process.env.NODE_ENV = 'development'
      return () => {
        process.env.NODE_ENV = origEnv
      }
    },
    fn: () => lib.env.isNodeDev(),
    expect: true,
    info: 'isNodeDev true when NODE_ENV=development',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '-p']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isProd(),
    expect: true,
    info: 'isProd true when -p in argv',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '--verbose']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isVerbose(),
    expect: true,
    info: 'isVerbose true when --verbose in argv',
  },
  {
    before: () => {
      process.env.MAGIC_TEST_VERBOSE = '1'
      return () => {
        delete process.env.MAGIC_TEST_VERBOSE
      }
    },
    fn: () => lib.env.isVerbose(),
    expect: true,
    info: 'isVerbose true when MAGIC_TEST_VERBOSE=1',
  },
  {
    before: () => {
      process.env.MAGIC_TEST_ERROR_LENGTH = '50'
      return () => {
        delete process.env.MAGIC_TEST_ERROR_LENGTH
      }
    },
    fn: () => lib.env.getErrorLength(),
    expect: 50,
    info: 'getErrorLength returns parsed value from env',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '--timing']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isTimingEnabled(),
    expect: true,
    info: 'isTimingEnabled true when --timing in argv',
  },
  {
    before: () => {
      process.env.MAGIC_TEST_TIMING = '1'
      return () => {
        delete process.env.MAGIC_TEST_TIMING
      }
    },
    fn: () => lib.env.isTimingEnabled(),
    expect: true,
    info: 'isTimingEnabled true when MAGIC_TEST_TIMING=1',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '--failed-only']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: true,
    info: 'isFailedOnly true when --failed-only in argv',
  },
  {
    before: () => {
      process.env.MAGIC_TEST_FAILED_ONLY = '1'
      return () => {
        delete process.env.MAGIC_TEST_FAILED_ONLY
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: true,
    info: 'isFailedOnly true when MAGIC_TEST_FAILED_ONLY=1',
  },
  {
    before: () => {
      delete process.env.MAGIC_TEST_FAILED_ONLY
      process.argv = ['node', 'test.js']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: false,
    info: 'isFailedOnly false without env or argv flag',
  },
  {
    before: () => {
      delete process.env.MAGIC_TEST_ERROR_LENGTH
      process.env.MAGIC_TEST_FAILED_ONLY = '1'
      return () => {
        delete process.env.MAGIC_TEST_FAILED_ONLY
      }
    },
    fn: () => lib.env.getErrorLength(),
    expect: 0,
    info: 'getErrorLength returns 0 (no truncation) under --failed-only',
  },
  {
    before: () => {
      process.env.MAGIC_TEST_ERROR_LENGTH = '50'
      process.env.MAGIC_TEST_FAILED_ONLY = '1'
      return () => {
        delete process.env.MAGIC_TEST_ERROR_LENGTH
        delete process.env.MAGIC_TEST_FAILED_ONLY
      }
    },
    fn: () => lib.env.getErrorLength(),
    expect: 50,
    info: 'explicit MAGIC_TEST_ERROR_LENGTH wins over the --failed-only default',
  },
]

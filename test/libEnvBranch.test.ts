import * as lib from '#src/index.js'

/**
 * Set (or clear, with undefined) an env var for a test; the returned cleanup
 * restores whatever was there before. A blind `delete` would wipe a value the
 * RUNNER itself set: running the suite with --failed-only puts
 * MAGIC_TEST_FAILED_ONLY=1 in this very process, and a test deleting it would
 * un-gate every later print of the run (and every worker spawned after it).
 */
const withEnv = (key: string, value: string | undefined): (() => void) => {
  const saved = process.env[key]
  if (value === undefined) {
    delete process.env[key]
  } else {
    process.env[key] = value
  }
  return () => {
    if (saved === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved
    }
  }
}

const origArgv = process.argv.slice()

export default [
  {
    before: () => withEnv('NODE_ENV', 'production'),
    fn: () => lib.env.isNodeProd(),
    expect: true,
    info: 'isNodeProd true when NODE_ENV=production',
  },
  {
    before: () => withEnv('NODE_ENV', 'development'),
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
    before: () => withEnv('MAGIC_TEST_VERBOSE', '1'),
    fn: () => lib.env.isVerbose(),
    expect: true,
    info: 'isVerbose true when MAGIC_TEST_VERBOSE=1',
  },
  {
    before: () => withEnv('MAGIC_TEST_ERROR_LENGTH', '50'),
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
    before: () => withEnv('MAGIC_TEST_TIMING', '1'),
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
    before: () => withEnv('MAGIC_TEST_FAILED_ONLY', '1'),
    fn: () => lib.env.isFailedOnly(),
    expect: true,
    info: 'isFailedOnly true when MAGIC_TEST_FAILED_ONLY=1',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '--fail']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: true,
    info: 'isFailedOnly true when the --fail alias is in argv',
  },
  {
    before: () => {
      process.argv = ['node', 'test.js', '--failed']
      return () => {
        process.argv = origArgv
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: true,
    info: 'isFailedOnly true when the --failed alias is in argv',
  },
  {
    before: () => {
      const restoreEnv = withEnv('MAGIC_TEST_FAILED_ONLY', undefined)
      process.argv = ['node', 'test.js']
      return () => {
        process.argv = origArgv
        restoreEnv()
      }
    },
    fn: () => lib.env.isFailedOnly(),
    expect: false,
    info: 'isFailedOnly false without env or argv flag',
  },
  {
    before: () => {
      const restoreLength = withEnv('MAGIC_TEST_ERROR_LENGTH', undefined)
      const restoreFailed = withEnv('MAGIC_TEST_FAILED_ONLY', '1')
      return () => {
        restoreLength()
        restoreFailed()
      }
    },
    fn: () => lib.env.getErrorLength(),
    expect: undefined,
    info: 'getErrorLength is NOT influenced by --failed-only (output-only flag; use --error-length 0 for untruncated strings)',
  },
]

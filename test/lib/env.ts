import type { Test } from '#src/types.js'

import { env } from '#lib/env.js'

// Store original env
const originalEnv = { ...process.env }
const _originalArgv = [...process.argv]

// Helper to temporarily modify env
const withEnv = (envVars: Record<string, string | undefined>, fn: () => unknown) => {
  const keysToDelete = Object.keys(process.env).filter(k => !(k in envVars))
  const originalValues: Record<string, string | undefined> = {}

  // Save original values
  for (const key of keysToDelete) {
    originalValues[key] = process.env[key]
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(envVars)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  try {
    return fn()
  } finally {
    // Restore
    for (const key of keysToDelete) {
      if (originalValues[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = originalValues[key]
      }
    }
    for (const key of Object.keys(envVars)) {
      if (originalEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = originalEnv[key]
      }
    }
  }
}

const withArgv = (args: string[], fn: () => unknown) => {
  const original = [...process.argv]
  process.argv = ['node', 'test', ...args]
  try {
    return fn()
  } finally {
    process.argv = original
  }
}

export default [
  // isNodeProd
  {
    fn: () => withEnv({ NODE_ENV: 'production' }, () => env.isNodeProd()),
    expect: true,
    info: 'isNodeProd returns true for production',
  },
  {
    fn: () => withEnv({ NODE_ENV: 'development' }, () => env.isNodeProd()),
    expect: false,
    info: 'isNodeProd returns false for development',
  },
  {
    fn: () => withEnv({ NODE_ENV: 'test' }, () => env.isNodeProd()),
    expect: false,
    info: 'isNodeProd returns false for test',
  },
  // isNodeDev
  {
    fn: () => withEnv({ NODE_ENV: 'development' }, () => env.isNodeDev()),
    expect: true,
    info: 'isNodeDev returns true for development',
  },
  {
    fn: () => withEnv({ NODE_ENV: 'production' }, () => env.isNodeDev()),
    expect: false,
    info: 'isNodeDev returns false for production',
  },
  // isProd
  {
    fn: () => withArgv(['-p'], () => env.isProd()),
    expect: true,
    info: 'isProd returns true with -p flag',
  },
  {
    fn: () => withArgv([], () => env.isProd()),
    expect: false,
    info: 'isProd returns false without -p flag',
  },
  // isVerbose
  // The runner's own flags leak into the test process (`t -l` sets
  // MAGIC_TEST_VERBOSE=*** so pin the env to empty for the argv contrast -
  // same pattern as the getErrorLength tests below.
  {
    fn: () => withEnv({}, () => withArgv(['--verbose'], () => env.isVerbose())),
    expect: true,
    info: 'isVerbose returns true with --verbose flag',
  },
  {
    fn: () => withEnv({}, () => withArgv(['-v'], () => env.isVerbose())),
    expect: false,
    info: 'isVerbose returns false with -v flag',
  },
  // getErrorLength - uncovered branches lines 31-32
  {
    fn: () => withEnv({}, () => withArgv([], () => env.getErrorLength())),
    expect: undefined,
    info: 'getErrorLength returns undefined when env var unset and not verbose',
  },
  {
    fn: () => withEnv({}, () => withArgv(['--verbose'], () => env.getErrorLength())),
    expect: 0,
    info: 'getErrorLength returns 0 when verbose and env var unset',
  },
  {
    fn: () => withEnv({ MAGIC_TEST_ERROR_LENGTH: '100' }, () => env.getErrorLength()),
    expect: 100,
    info: 'getErrorLength parses numeric env var',
  },
  {
    fn: () => withEnv({ MAGIC_TEST_ERROR_LENGTH: '0' }, () => env.getErrorLength()),
    expect: 0,
    info: 'getErrorLength handles zero',
  },
  {
    fn: () =>
      withEnv({ MAGIC_TEST_ERROR_LENGTH: 'invalid' }, () => {
        const result = env.getErrorLength()
        return Number.isNaN(result)
      }),
    expect: true,
    info: 'getErrorLength returns NaN for invalid string',
  },
  // isTimingEnabled
  {
    fn: () => withEnv({ MAGIC_TEST_TIMING: '1' }, () => env.isTimingEnabled()),
    expect: true,
    info: 'isTimingEnabled returns true with MAGIC_TEST_TIMING=1',
  },
  {
    fn: () => withEnv({ MAGIC_TEST_TIMING: '0' }, () => env.isTimingEnabled()),
    expect: false,
    info: 'isTimingEnabled returns false with MAGIC_TEST_TIMING=0',
  },
  {
    fn: () => withEnv({}, () => withArgv(['--timing'], () => env.isTimingEnabled())),
    expect: true,
    info: 'isTimingEnabled returns true with --timing argv flag',
  },
  {
    fn: () => withEnv({}, () => withArgv([], () => env.isTimingEnabled())),
    expect: false,
    info: 'isTimingEnabled returns false without flag or env',
  },
] satisfies Test[]

import type { Test } from '#src/types.js'

import path from 'node:path'

import { getCacheDir } from '#src/constants.js'

const original = process.env.MAGIC_TEST_CACHE_DIR

const withCacheDir = <T>(value: string | undefined, fn: () => T): T => {
  if (value === undefined) {
    delete process.env.MAGIC_TEST_CACHE_DIR
  } else {
    process.env.MAGIC_TEST_CACHE_DIR = value
  }
  try {
    return fn()
  } finally {
    if (original === undefined) {
      delete process.env.MAGIC_TEST_CACHE_DIR
    } else {
      process.env.MAGIC_TEST_CACHE_DIR = original
    }
  }
}

const tests: Test[] = [
  {
    fn: () => withCacheDir(undefined, () => getCacheDir()),
    expect: 'node_modules/.magic-test-cache',
    info: 'default cache dir is node_modules/.magic-test-cache',
  },
  {
    fn: () => withCacheDir('.cache/magic', () => getCacheDir()),
    expect: '.cache/magic',
    info: 'MAGIC_TEST_CACHE_DIR moves the cache (relative to the project) so CI can keep it across npm ci',
  },
  {
    fn: () => withCacheDir(path.join(process.cwd(), '.cache', 'abs'), () => getCacheDir()),
    expect: path.join('.cache', 'abs'),
    info: 'an absolute path inside the project is stored relative (every join is cwd-relative)',
  },
  {
    fn: () => withCacheDir('/tmp/magic-test-outside', () => getCacheDir()),
    expect: 'node_modules/.magic-test-cache',
    info: 'a path outside the project is refused (it would corrupt the cwd-relative joins)',
  },
  {
    fn: () => withCacheDir('', () => getCacheDir()),
    expect: 'node_modules/.magic-test-cache',
    info: 'an empty value falls back to the default',
  },
]

export default tests

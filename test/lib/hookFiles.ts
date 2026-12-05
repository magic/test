import type { TestCase } from '#src/types.js'

import {
  BEFORE_ALL_KEYS,
  AFTER_ALL_KEYS,
  beforeAllFileNames,
  afterAllFileNames,
  isBeforeAllFile,
  isAfterAllFile,
} from '#lib/hookFiles.js'

export default [
  {
    fn: () => BEFORE_ALL_KEYS,
    expect: [
      '/beforeAll.js',
      '/beforeall.js',
      '/beforeAll.ts',
      '/beforeall.ts',
      '/beforeAll.mjs',
      '/beforeall.mjs',
    ],
    info: 'BEFORE_ALL_KEYS lists all beforeAll variants in execution order',
  },
  {
    fn: () => AFTER_ALL_KEYS,
    expect: [
      '/afterAll.js',
      '/afterall.js',
      '/afterAll.ts',
      '/afterall.ts',
      '/afterAll.mjs',
      '/afterall.mjs',
    ],
    info: 'AFTER_ALL_KEYS lists all afterAll variants in execution order',
  },
  {
    fn: () => beforeAllFileNames,
    expect: [
      'beforeAll.js',
      'beforeall.js',
      'beforeAll.ts',
      'beforeall.ts',
      'beforeAll.mjs',
      'beforeall.mjs',
    ],
    info: 'beforeAllFileNames is BEFORE_ALL_KEYS without the leading slash',
  },
  {
    fn: () => afterAllFileNames,
    expect: [
      'afterAll.js',
      'afterall.js',
      'afterAll.ts',
      'afterall.ts',
      'afterAll.mjs',
      'afterall.mjs',
    ],
    info: 'afterAllFileNames is AFTER_ALL_KEYS without the leading slash',
  },
  {
    fn: () => isBeforeAllFile('beforeAll.js'),
    expect: true,
    info: 'isBeforeAllFile matches beforeAll.js',
  },
  {
    fn: () => isBeforeAllFile('beforeall.mjs'),
    expect: true,
    info: 'isBeforeAllFile matches the lowercase beforeall.mjs variant',
  },
  {
    fn: () => isBeforeAllFile('beforeAll.ts'),
    expect: true,
    info: 'isBeforeAllFile matches beforeAll.ts',
  },
  {
    fn: () => isBeforeAllFile('before.ts'),
    expect: false,
    info: 'isBeforeAllFile does not match a plain before.ts',
  },
  {
    fn: () => isBeforeAllFile('afterAll.js'),
    expect: false,
    info: 'isBeforeAllFile does not match afterAll files',
  },
  {
    fn: () => isBeforeAllFile('main.js'),
    expect: false,
    info: 'isBeforeAllFile does not match unrelated files',
  },
  {
    fn: () => isAfterAllFile('afterAll.js'),
    expect: true,
    info: 'isAfterAllFile matches afterAll.js',
  },
  {
    fn: () => isAfterAllFile('afterall.mjs'),
    expect: true,
    info: 'isAfterAllFile matches the lowercase afterall.mjs variant',
  },
  {
    fn: () => isAfterAllFile('afterAll.ts'),
    expect: true,
    info: 'isAfterAllFile matches afterAll.ts',
  },
  {
    fn: () => isAfterAllFile('after.ts'),
    expect: false,
    info: 'isAfterAllFile does not match a plain after.ts',
  },
  {
    fn: () => isAfterAllFile('beforeAll.js'),
    expect: false,
    info: 'isAfterAllFile does not match beforeAll files',
  },
  {
    fn: () => BEFORE_ALL_KEYS.every(k => isBeforeAllFile(k.slice(1))),
    expect: true,
    info: 'every BEFORE_ALL_KEY basename is recognized by isBeforeAllFile',
  },
  {
    fn: () => AFTER_ALL_KEYS.every(k => isAfterAllFile(k.slice(1))),
    expect: true,
    info: 'every AFTER_ALL_KEY basename is recognized by isAfterAllFile',
  },
] satisfies TestCase[]

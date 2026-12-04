import type { TestCase } from '#src/types.js'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { normalizeFilterPaths } from '#src/bin/t.js'
import { is } from '#src/index.js'

let cwd: string

// Lazy expectations: cwd is only known after beforeAll ran
const expectDeep =
  (expected: () => unknown) =>
  (v: unknown): boolean =>
    is.deep.equal(v, expected())

const expectError =
  (needle: string) =>
  (v: unknown): boolean =>
    is.error(v) && v.message.includes(needle)

const run = async (values: string[]): Promise<unknown> => {
  try {
    return await normalizeFilterPaths(values, cwd)
  } catch (e) {
    return e
  }
}

export default {
  beforeAll: async () => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-test-filter-'))
    fs.mkdirSync(path.join(cwd, 'test', 'lib', 'caches'), { recursive: true })
    fs.mkdirSync(path.join(cwd, 'src'), { recursive: true })
    fs.writeFileSync(path.join(cwd, 'test', 'lib', 'caches', 'cache.ts'), 'export default []')
    fs.writeFileSync(path.join(cwd, 'test', 'lib', 'other.js'), 'export default []')
    fs.writeFileSync(path.join(cwd, 'test', 'bad.json'), '{}')
    fs.writeFileSync(path.join(cwd, 'test', 'decl.d.ts'), 'export {}')
  },
  afterAll: async () => {
    fs.rmSync(cwd, { recursive: true, force: true })
  },
  tests: [
    {
      fn: () => run(['test/lib/caches']),
      expect: expectDeep(() => [path.join(cwd, 'test', 'lib', 'caches')]),
      info: 'relative dir resolves against cwd',
    },
    {
      fn: () => run(['./test/lib/caches/cache.ts']),
      expect: expectDeep(() => [path.join(cwd, 'test', 'lib', 'caches', 'cache.ts')]),
      info: './ prefix is stripped and the file resolves against cwd',
    },
    {
      fn: () => run([path.join(cwd, 'test', 'lib')]),
      expect: expectDeep(() => [path.join(cwd, 'test', 'lib')]),
      info: 'absolute paths pass through unchanged',
    },
    {
      fn: () => run(['test']),
      expect: expectDeep(() => [path.join(cwd, 'test')]),
      info: 'the test/ root itself is allowed',
    },
    {
      fn: () => run(['test/lib/caches', 'test/lib/other.js']),
      expect: expectDeep(() => [
        path.join(cwd, 'test', 'lib', 'caches'),
        path.join(cwd, 'test', 'lib', 'other.js'),
      ]),
      info: 'multiple paths are preserved in order',
    },
    {
      fn: () => run(['test/missing']),
      expect: expectError('does not exist'),
      info: 'missing path throws a clear error',
    },
    {
      fn: () => run(['src']),
      expect: expectError('must be inside test/'),
      info: 'paths outside test/ are rejected',
    },
    {
      fn: () => run(['.']),
      expect: expectError('must be inside test/'),
      info: 'the cwd itself is rejected',
    },
    {
      fn: () => run(['test/bad.json']),
      expect: expectError('must be .ts, .js or .mjs'),
      info: 'non-test file extensions are rejected',
    },
    {
      fn: () => run(['test/decl.d.ts']),
      expect: expectError('does not support .d.ts'),
      info: '.d.ts files are rejected',
    },
  ] satisfies TestCase[],
}

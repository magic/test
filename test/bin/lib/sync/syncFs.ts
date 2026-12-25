import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import {
  fileExists,
  isDirectory,
  mkdirpSync,
  readText,
  statOrNull,
  writeTextAtomic,
} from '#src/bin/lib/sync/syncFs.js'

const withDir = async (fn: (dir: string) => unknown): Promise<unknown> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-syncfs-'))
  try {
    return await fn(dir)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

export default [
  {
    fn: () =>
      withDir(async dir => {
        const file = path.join(dir, 'a.txt')
        await fs.writeFile(file, 'hello')
        return [fileExists(file), fileExists(dir), fileExists(path.join(dir, 'ghost'))]
      }),
    expect: [true, true, false],
    info: 'fileExists: files and directories exist, missing paths do not',
  },
  {
    fn: () =>
      withDir(async dir => {
        const file = path.join(dir, 'a.txt')
        await fs.writeFile(file, 'hello')
        return [isDirectory(dir), isDirectory(file), isDirectory(path.join(dir, 'ghost'))]
      }),
    expect: [true, false, false],
    info: 'isDirectory: true only for directories',
  },
  {
    fn: () =>
      withDir(async dir => {
        const file = path.join(dir, 'a.txt')
        await fs.writeFile(file, 'hello ☃')
        return readText(file)
      }),
    expect: 'hello ☃',
    info: 'readText returns utf-8 content',
  },
  {
    fn: () =>
      withDir(async dir => {
        const file = path.join(dir, 'a.txt')
        await fs.writeFile(file, 'hello')
        const stat = statOrNull(file)
        return [stat !== null, stat?.isFile() === true, statOrNull(path.join(dir, 'ghost'))]
      }),
    expect: (v: unknown[]) => v[0] === true && v[1] === true && v[2] === null,
    info: 'statOrNull: Stats for existing paths, null for missing ones',
  },
  {
    fn: () =>
      withDir(async dir => {
        const nested = path.join(dir, 'a', 'b', 'c')
        mkdirpSync(nested)
        return isDirectory(nested)
      }),
    expect: true,
    info: 'mkdirpSync creates nested directories',
  },
  {
    fn: () =>
      withDir(async dir => {
        const file = path.join(dir, 'out.txt')
        writeTextAtomic(file, 'first')
        writeTextAtomic(file, 'second')
        return readText(file)
      }),
    expect: 'second',
    info: 'writeTextAtomic creates and atomically overwrites',
  },
  {
    fn: () =>
      withDir(async dir => {
        // rename onto a directory fails — the temp file must be cleaned up
        const target = path.join(dir, 'adir')
        mkdirpSync(target)
        let threw = false
        try {
          writeTextAtomic(target, 'nope')
        } catch {
          threw = true
        }
        const leftovers = (await fs.readdir(dir)).filter(n => n.endsWith('.tmp'))
        return [threw, leftovers.length]
      }),
    expect: (v: unknown[]) => v[0] === true && v[1] === 0,
    info: 'writeTextAtomic cleans up its temp file when the rename fails',
  },
] satisfies Test[]

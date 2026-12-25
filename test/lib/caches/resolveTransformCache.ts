import type { Test } from '#src/types.js'

import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { getResolveTransform, recordResolveTransform } from '#lib/caches/resolveTransformCache.js'
import { CACHE_DIR } from '#src/constants.js'

/**
 * The resolve-transform disk cache WITHOUT calling clearResolveTransformCache:
 * that helper wipes the whole shared DIR (the running collection depends on
 * it), so the memory layer, the sentinel, and the DISK-read path are each
 * exercised with unique keys instead — a manual key write covers the disk
 * read, and recordResolveTransform's async write is verified on disk.
 *
 * The key scheme is mirrored from the module: sha256(code + NUL +
 * path.resolve(sourceDir)).
 */

const DIR = path.join(CACHE_DIR, 'resolve-transform')

const keyFor = (code: string, sourceDir: string): string =>
  crypto
    .createHash('sha256')
    .update(code)
    .update('\u0000')
    .update(path.resolve(sourceDir))
    .digest('hex')

const SAME_SENTINEL = '\u0000RESOLVE_SAME'

/** Unique-per-run source dir + code so every case starts on a cold key. */
const RUN = `${process.pid}-${Date.now().toString(36)}`
const uniqueDir = (tag: string): string => path.join(os.tmpdir(), `magic-rtc-${RUN}-${tag}`)
const uniqueCode = (tag: string): string => `export const ${tag} = '${RUN}'\n`

const written: string[] = []

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export default {
  afterAll: async () => {
    // remove only the files this run created (never the shared DIR)
    await Promise.all(written.map(file => fs.rm(file, { force: true }).catch(() => undefined)))
  },
  tests: [
    {
      fn: async () => {
        const code = uniqueCode('missA')
        const result = await getResolveTransform(code, uniqueDir('missA'))
        return result
      },
      expect: (v: string | null) => v === null,
      info: 'an unknown (code, sourceDir) pair is a miss',
    },
    {
      fn: async () => {
        const code = uniqueCode('memB')
        const dir = uniqueDir('memB')
        recordResolveTransform(code, dir, 'TRANSFORMED-B')
        // the memory layer is synchronous; the disk write is fire-and-forget
        const hit = await getResolveTransform(code, dir)
        return hit
      },
      expect: 'TRANSFORMED-B',
      info: 'record then get returns the transformed code (memory hit)',
    },
    {
      fn: async () => {
        const code = uniqueCode('sameC')
        const dir = uniqueDir('sameC')
        // transformed === code stores the sentinel, and the getter hands back
        // the ORIGINAL code (not the sentinel bytes)
        recordResolveTransform(code, dir, code)
        const hit = await getResolveTransform(code, dir)
        return hit === code
      },
      expect: true,
      info: 'a no-change result is stored as a sentinel and read back as the original code',
    },
    {
      fn: async () => {
        const code = uniqueCode('sameD')
        const dir = uniqueDir('sameD')
        recordResolveTransform(code, dir, code)
        const file = path.join(DIR, keyFor(code, dir) + '.js')
        written.push(file)
        let onDisk: string | null = null
        for (let i = 0; i < 100 && onDisk === null; i++) {
          try {
            onDisk = await fs.readFile(file, 'utf-8')
          } catch {
            await sleep(25)
          }
        }
        return onDisk === SAME_SENTINEL
      },
      expect: true,
      info: 'the sentinel (not the code) is what lands on disk',
    },
    {
      fn: async () => {
        // DISK-read path: write the entry manually with a key the memory
        // layer has never seen (fresh unique code), then get must read it
        const code = uniqueCode('diskE')
        const dir = uniqueDir('diskE')
        const file = path.join(DIR, keyFor(code, dir) + '.js')
        await fs.mkdirp(DIR)
        await fs.writeFile(file, 'TRANSFORMED-E')
        written.push(file)
        const hit = await getResolveTransform(code, dir)
        return hit
      },
      expect: 'TRANSFORMED-E',
      info: 'a manually written disk entry is read (memory miss → disk hit)',
    },
    {
      fn: async () => {
        // disk sentinel: manual write, getter returns the original code
        const code = uniqueCode('diskSentinelF')
        const dir = uniqueDir('diskSentinelF')
        const file = path.join(DIR, keyFor(code, dir) + '.js')
        await fs.mkdirp(DIR)
        await fs.writeFile(file, SAME_SENTINEL)
        written.push(file)
        const hit = await getResolveTransform(code, dir)
        return hit === code
      },
      expect: true,
      info: 'a disk sentinel reads back as the original code',
    },
    {
      fn: async () => {
        // the key includes the RESOLVED sourceDir — the same code from a
        // different directory is a different entry (a miss)
        const code = uniqueCode('dirG')
        recordResolveTransform(code, uniqueDir('dirG1'), 'TRANSFORMED-G')
        const otherDir = await getResolveTransform(code, uniqueDir('dirG2'))
        return otherDir
      },
      expect: (v: string | null) => v === null,
      info: 'the same code from a different sourceDir misses (dir is part of the key)',
    },
    {
      fn: async () => {
        // recordResolveTransform persists asynchronously — the file shows up
        // without the caller awaiting anything
        const code = uniqueCode('persistH')
        const dir = uniqueDir('persistH')
        recordResolveTransform(code, dir, 'TRANSFORMED-H')
        const file = path.join(DIR, keyFor(code, dir) + '.js')
        written.push(file)
        let onDisk: string | null = null
        for (let i = 0; i < 100 && onDisk === null; i++) {
          try {
            onDisk = await fs.readFile(file, 'utf-8')
          } catch {
            await sleep(25)
          }
        }
        return onDisk
      },
      expect: 'TRANSFORMED-H',
      info: 'the fire-and-forget write lands on disk (atomic temp + rename)',
    },
  ],
} satisfies { afterAll: () => Promise<void>; tests: Test[] }

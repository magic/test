import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { ddl, ddlHold, ddlRelease } from '#lib/svelte/compile/ddl.js'

// The ddl helpers only act when MAGIC_TEST_DDL is set. `ddl` appends its
// trace lines to the file at MAGIC_TEST_DDL_FILE (default
// node_modules/.magic-test-ddl.log) — never to stdout — and the hold/release
// pair maintains a shared globalThis.__DDL map.
//
// The env mutation lives in the `withDdlEnv` helper below, NOT in any test fn
// source — source-level global detection therefore cannot see it, so every
// test is flagged `__isolate: true`: the runner routes them to an isolated
// worker batch, where process.env is a private copy, so MAGIC_TEST_DDL never
// leaks into sibling suites on the main thread (the old [DDL] noise in
// parallel svelte-compile tests).
//
// In the shared worker the tests run sequentially, but each still sets its
// own state defensively and never deletes the shared __DDL object (only its
// own keys). Every output test gets its own fresh temp file via withDdlEnv,
// so sibling output cannot pollute expectations.
//
// Cross-suite hazard: ddlHold creates globalThis.__DDL while other isolated
// main-thread tests run their snapshot/restore cycles. __DDL is in the
// isolation skipProps list, so a sibling restore cannot delete it mid-test
// (the rare "waiting: false" flake). Covered by the "restore does not delete a
// __DDL created after the snapshot" test in test/run/isolation.ts.

let fileCounter = 0

/**
 * Runs fn with MAGIC_TEST_DDL=1 and MAGIC_TEST_DDL_FILE pointed at a fresh
 * temp file; the env and the file are restored/removed afterwards.
 */
const withDdlEnv = async <T>(fn: (file: string) => Promise<T>): Promise<T> => {
  const savedDdl = process.env.MAGIC_TEST_DDL
  const savedFile = process.env.MAGIC_TEST_DDL_FILE
  fileCounter += 1
  const file = path.join(os.tmpdir(), `magic-test-ddl-${process.pid}-${fileCounter}.log`)
  process.env.MAGIC_TEST_DDL = '1'
  process.env.MAGIC_TEST_DDL_FILE = file
  try {
    return await fn(file)
  } finally {
    if (savedDdl === undefined) {
      delete process.env.MAGIC_TEST_DDL
    } else {
      process.env.MAGIC_TEST_DDL = savedDdl
    }
    if (savedFile === undefined) {
      delete process.env.MAGIC_TEST_DDL_FILE
    } else {
      process.env.MAGIC_TEST_DDL_FILE = savedFile
    }
    try {
      fs.rmSync(file, { force: true })
    } catch {
      // cleanup is best-effort
    }
  }
}

const readDdlFile = (file: string): string => {
  try {
    return fs.readFileSync(file, 'utf-8')
  } catch {
    return ''
  }
}

const dropKey = (key: string) => {
  const g = globalThis as { __DDL?: { map: Map<string, string[]> } }
  g.__DDL?.map.delete(key)
}

export default [
  {
    fn: () =>
      withDdlEnv(async file => {
        ddl('hello')
        return readDdlFile(file)
      }),
    expect: '[DDL] hello\n',
    __isolate: true,
    info: 'ddl appends a prefixed trace line to MAGIC_TEST_DDL_FILE when set',
  },
  {
    fn: () =>
      withDdlEnv(async file => {
        delete process.env.MAGIC_TEST_DDL
        ddl('silent')
        return fs.existsSync(file)
      }),
    expect: false,
    __isolate: true,
    info: 'ddl is a no-op when MAGIC_TEST_DDL is unset',
  },
  {
    fn: () => {
      /*
       * Without MAGIC_TEST_DDL_FILE the trace lands in
       * <cwd>/node_modules/.magic-test-ddl.log. The file is removed before
       * and after so the assertion is about THIS ddl() call only.
       */
      const savedDdl = process.env.MAGIC_TEST_DDL
      const savedFile = process.env.MAGIC_TEST_DDL_FILE
      const defaultFile = path.join(process.cwd(), 'node_modules', '.magic-test-ddl.log')
      process.env.MAGIC_TEST_DDL = '1'
      delete process.env.MAGIC_TEST_DDL_FILE
      try {
        fs.rmSync(defaultFile, { force: true })
        ddl('default-path')
        return readDdlFile(defaultFile).includes('[DDL] default-path')
      } finally {
        if (savedDdl === undefined) {
          delete process.env.MAGIC_TEST_DDL
        } else {
          process.env.MAGIC_TEST_DDL = savedDdl
        }
        if (savedFile === undefined) {
          delete process.env.MAGIC_TEST_DDL_FILE
        } else {
          process.env.MAGIC_TEST_DDL_FILE = savedFile
        }
        try {
          fs.rmSync(defaultFile, { force: true })
        } catch {
          // cleanup is best-effort
        }
      }
    },
    expect: true,
    __isolate: true,
    info: 'ddl falls back to node_modules/.magic-test-ddl.log without MAGIC_TEST_DDL_FILE',
  },
  {
    fn: () =>
      withDdlEnv(async () => {
        ddlHold('holdA', 'w1')
        ddlHold('holdA', 'w2')
        ddlHold('holdB', 'w3')
        try {
          const map = (globalThis as { __DDL?: { map: Map<string, string[]> } }).__DDL?.map
          return { a: map?.get('holdA'), b: map?.get('holdB') }
        } finally {
          dropKey('holdA')
          dropKey('holdB')
        }
      }),
    expect: { a: ['w1', 'w2'], b: ['w3'] },
    __isolate: true,
    info: 'ddlHold accumulates waiters per key on the process DDL map',
  },
  {
    fn: () =>
      withDdlEnv(async () => {
        ddlHold('relA', 'w1')
        ddlHold('relA', 'w2')
        try {
          const map = (globalThis as { __DDL?: { map: Map<string, string[]> } }).__DDL?.map
          ddlRelease('relA', 'w1')
          /*
           * Copy, don't hold: ddlRelease splices the array the map stores, so
           * a live reference reports the state AFTER the next release — which
           * is [] here. The expectation was unreachable and only ever "passed"
           * through the empty-side deep-equal hole.
           */
          const remaining = [...(map?.get('relA') ?? [])]
          ddlRelease('relA', 'w2')
          return { remaining, keyRemovedAfterLastRelease: !(map?.has('relA') ?? true) }
        } finally {
          dropKey('relA')
        }
      }),
    expect: { remaining: ['w2'], keyRemovedAfterLastRelease: true },
    __isolate: true,
    info: 'ddlRelease removes a waiter and drops the key once empty',
  },
  {
    fn: () => withDdlEnv(async () => (ddlRelease('missing', 'w'), 'no-throw')),
    expect: 'no-throw',
    __isolate: true,
    info: 'ddlRelease tolerates unknown keys',
  },
] satisfies Test[]

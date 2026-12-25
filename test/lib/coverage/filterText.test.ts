import type { FileCoverage } from '#lib/coverage/types.js'
import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { FileFilter } from '#lib/coverage/filter.js'
import { printTextReport } from '#lib/coverage/text.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const CWD = '/home/dev/proj'

const fileCoverage = (over: Partial<FileCoverage> = {}): FileCoverage => ({
  path: '/home/dev/proj/src/a.js',
  all: false,
  statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } } },
  s: { '0': 1 },
  fnMap: {},
  f: {},
  branchMap: {},
  b: {},
  ...over,
})

export default [
  {
    fn: () => {
      const filter = new FileFilter({ cwd: CWD, include: ['src'], extensions: ['.js', '.ts'] })
      return {
        inside: filter.shouldInstrument(`${CWD}/src/lib/a.js`),
        outside: filter.shouldInstrument(`${CWD}/docs/a.js`),
        wrongExt: filter.shouldInstrument(`${CWD}/src/lib/a.svelte`),
        aboveRoot: filter.shouldInstrument('/tmp/a.js'),
        root: filter.shouldInstrument(CWD),
      }
    },
    expect: has.properties({
      inside: true,
      outside: false,
      wrongExt: false,
      aboveRoot: false,
      root: false,
    }),
    info: 'shouldInstrument honours include patterns and extensions',
  },
  {
    fn: () => {
      const filter = new FileFilter({
        cwd: CWD,
        include: ['src'],
        exclude: ['**/*.d.ts', 'src/generated/**'],
        extensions: ['.ts'],
      })
      return {
        dts: filter.shouldInstrument(`${CWD}/src/types.d.ts`),
        generated: filter.shouldInstrument(`${CWD}/src/generated/a.ts`),
        normal: filter.shouldInstrument(`${CWD}/src/a.ts`),
        nodeModules: filter.shouldInstrument(`${CWD}/src/node_modules/x/a.ts`),
      }
    },
    expect: has.properties({ dts: false, generated: false, normal: true, nodeModules: false }),
    info: 'exclude patterns and node_modules are dropped',
  },
  {
    fn: () => {
      // a negated exclude re-includes what the exclude dropped
      const filter = new FileFilter({
        cwd: CWD,
        include: ['src'],
        exclude: ['src/**', '!src/keep/**'],
        extensions: ['.js'],
      })
      return {
        kept: filter.shouldInstrument(`${CWD}/src/keep/a.js`),
        dropped: filter.shouldInstrument(`${CWD}/src/other/a.js`),
      }
    },
    expect: has.properties({ kept: true, dropped: false }),
    info: 'a negated exclude pattern re-includes matching files',
  },
  {
    fn: () => {
      // a negated include entry behaves like an exclude
      const filter = new FileFilter({
        cwd: CWD,
        include: ['src', '!src/skip/**'],
        extensions: ['.js'],
      })
      return {
        skip: filter.shouldInstrument(`${CWD}/src/skip/a.js`),
        keep: filter.shouldInstrument(`${CWD}/src/a.js`),
      }
    },
    expect: has.properties({ skip: false, keep: true }),
    info: 'a negated include entry excludes matching files',
  },
  {
    fn: () => {
      const filter = new FileFilter({ cwd: CWD, extensions: ['.js'] })
      const first = filter.shouldInstrument(`${CWD}/src/a.js`)
      const second = filter.shouldInstrument(`${CWD}/src/a.js`)
      // no include patterns: everything below the root is instrumented
      return { first, second, cached: first === second }
    },
    expect: has.properties({ first: true, second: true, cached: true }),
    info: 'without include patterns everything in the project is included, and cached',
  },
  {
    fn: async () => {
      const root = path.join('/tmp', `magic-test-covfilter-${Date.now()}`)
      fs.rmSync(root, { recursive: true, force: true })
      for (const dir of ['src/lib', 'src/generated', 'test', 'node_modules/dep', 'docs']) {
        fs.mkdirSync(path.join(root, dir), { recursive: true })
      }
      for (const file of [
        'src/lib/a.js',
        'src/generated/b.js',
        'src/c.d.ts',
        'test/a.js',
        'node_modules/dep/c.js',
        'docs/readme.md',
      ]) {
        fs.writeFileSync(path.join(root, file), '// x\n')
      }
      try {
        const filter = new FileFilter({
          cwd: root,
          include: ['src'],
          exclude: ['src/generated/**', '**/*.d.ts'],
          extensions: ['.js', '.ts'],
        })
        const found = (await filter.globAll()).map(f => path.relative(root, f)).sort()
        const missing = new FileFilter({ cwd: path.join(root, 'nope'), extensions: ['.js'] })
        return { found, missing: await missing.globAll() }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (res: { found: string[]; missing: string[] }) =>
      has.properties({
        found: is.deep.equal([path.join('src', 'lib', 'a.js')]),
        missing: is.len.eq(0),
      })(res),
    info: 'globAll walks the tree, skipping excluded and node_modules directories',
  },
  {
    fn: () => {
      const files = new Map<string, FileCoverage>([
        [`${CWD}/src/lib/a.js`, fileCoverage()],
        [`${CWD}/src/lib/b.js`, fileCoverage({ path: `${CWD}/src/lib/b.js`, s: { '0': 0 } })],
        [`${CWD}/src/c.js`, fileCoverage({ path: `${CWD}/src/c.js` })],
      ])
      const report = printTextReport(files, { color: false, print: false, maxCols: 0 })
      return {
        hasAllFiles: report.includes('All files'),
        hasTree: report.includes('src/lib') && report.includes('a.js'),
        hasHeader: report.includes('% Stmts') && report.includes('% Branch'),
        endsWithNewline: report.endsWith('\n'),
        rows: report.trim().split('\n').length,
      }
    },
    expect: has.properties({
      hasAllFiles: true,
      hasTree: true,
      hasHeader: true,
      endsWithNewline: true,
      // separator, header, separator, All files + src + c.js + src/lib + a.js
      // + b.js, repeated summary, separator
      rows: 11,
    }),
    info: 'printTextReport renders the istanbul-style table',
  },
  {
    fn: () => {
      // narrow table: names and the missing column are truncated
      const files = new Map<string, FileCoverage>([
        [
          `${CWD}/src/a-very-long-file-name-here.js`,
          fileCoverage({ path: `${CWD}/src/a-very-long-file-name-here.js` }),
        ],
      ])
      const wide = printTextReport(files, { color: false, print: false, maxCols: 0 })
      const narrow = printTextReport(files, { color: false, print: false, maxCols: 70 })
      return {
        wideLonger: wide.length > narrow.length,
        narrowHasEllipsis: narrow.includes('...'),
        // the root name is truncated too, so only the wide table spells it out
        wideHasAllFiles: wide.includes('All files'),
        narrowHasTruncatedRoot: narrow.includes('...files'),
        sameRowCount: wide.trim().split('\n').length === narrow.trim().split('\n').length,
      }
    },
    expect: has.properties({
      wideLonger: true,
      narrowHasEllipsis: true,
      wideHasAllFiles: true,
      narrowHasTruncatedRoot: true,
      sameRowCount: true,
    }),
    info: 'maxCols truncates long file names with an ellipsis',
  },
  {
    fn: () => {
      // color output wraps the percentages in ansi codes
      const files = new Map<string, FileCoverage>([[`${CWD}/src/a.js`, fileCoverage()]])
      const colored = printTextReport(files, { color: true, print: false, maxCols: 0 })
      const plain = printTextReport(files, { color: false, print: false, maxCols: 0 })
      return {
        hasAnsi: colored.includes('\u001b['),
        plainHasNoAnsi: !plain.includes('\u001b['),
        sameLengthOfText: colored.replace(/\u001b\[[0-9;]*m/g, '').length === plain.length,
      }
    },
    expect: has.properties({ hasAnsi: true, plainHasNoAnsi: true, sameLengthOfText: true }),
    info: 'color output adds ansi codes without changing the table text',
  },
  {
    fn: () => {
      // a file without any statements reports 0% instead of dividing by zero
      const empty = fileCoverage({
        path: `${CWD}/src/empty.js`,
        statementMap: {},
        s: {},
        fnMap: {},
        f: {},
      })
      const files = new Map<string, FileCoverage>([
        [`${CWD}/src/a.js`, fileCoverage()],
        [`${CWD}/src/empty.js`, empty],
      ])
      const report = printTextReport(files, { color: false, print: false, maxCols: 0 })
      return { hasZeros: report.includes('|       0 |'), hasRow: report.includes('empty.js') }
    },
    expect: has.properties({ hasZeros: true, hasRow: true }),
    info: 'a file without statements renders as 0 rather than NaN',
  },
] satisfies Test[]

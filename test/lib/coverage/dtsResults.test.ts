import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { buildCoverageMap } from '#lib/coverage/index.js'
import { printTextReport } from '#lib/coverage/text.js'
import {
  countLines,
  dtsFileCoverage,
  readDtsCoverageResults,
  writeDtsCoverageResults,
  DTS_COVERAGE_FILE_ENV,
} from '#lib/dts/coverageResults.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const makeTree = (name: string): string => {
  const root = path.join('/tmp', `magic-test-dtscov-${name}-${Date.now()}`)
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(path.join(root, 'src'), { recursive: true })
  return root
}

export default [
  {
    fn: () => countLines('a\nb\nc\n'),
    expect: 3,
    info: 'countLines ignores the trailing newline',
  },
  {
    fn: () => countLines('a\nb\nc'),
    expect: 3,
    info: 'countLines counts a file without trailing newline',
  },
  {
    fn: () => dtsFileCoverage('/x/a.d.ts', true, 3),
    expect: (fc: unknown) =>
      has.properties({
        all: true,
        s: is.deep.equal({ 1: 1, 2: 1, 3: 1 }),
      })(fc),
    info: 'a passing verdict synthesizes one hit statement per line',
  },
  {
    fn: () => dtsFileCoverage('/x/a.d.ts', false, 2),
    expect: (fc: unknown) =>
      has.properties({
        all: true,
        s: is.deep.equal({ 1: 0, 2: 0 }),
      })(fc),
    info: 'a failing verdict synthesizes one missed statement per line',
  },
  {
    fn: async () => {
      const root = makeTree('roundtrip')
      try {
        const file = path.join(root, 'dts-coverage.json')
        const prev = process.env[DTS_COVERAGE_FILE_ENV]
        process.env[DTS_COVERAGE_FILE_ENV] = file
        try {
          await writeDtsCoverageResults([
            { file: path.join(root, 'src', 'a.d.ts'), pass: true },
            { file: path.join(root, 'src', 'b.d.ts'), pass: false },
          ])
          const entries = await readDtsCoverageResults(file)
          return entries.map(e => [e.file.endsWith('.d.ts'), e.pass])
        } finally {
          if (prev === undefined) {
            delete process.env[DTS_COVERAGE_FILE_ENV]
          } else {
            process.env[DTS_COVERAGE_FILE_ENV] = prev
          }
        }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (rows: unknown) =>
      is.deep.equal(rows)([
        [true, true],
        [true, false],
      ]),
    info: 'verdicts round-trip through the env-named JSON file',
  },
  {
    fn: async () => {
      const root = makeTree('missing')
      try {
        return await readDtsCoverageResults(path.join(root, 'nope.json'))
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (entries: unknown[]) => is.len.eq(0)(entries),
    info: 'a missing verdict file yields no entries',
  },
  {
    fn: async () => {
      const root = makeTree('broken')
      try {
        const file = path.join(root, 'dts-coverage.json')
        fs.writeFileSync(file, '{ not json', 'utf8')
        const garbage = await readDtsCoverageResults(file)
        fs.writeFileSync(file, JSON.stringify({ files: [{ file: 42 }, { pass: true }] }), 'utf8')
        const partial = await readDtsCoverageResults(file)
        return { garbage: garbage.length, partial: partial.length }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: has.properties({ garbage: 0, partial: 0 }),
    info: 'a malformed or partially malformed verdict file yields no entries',
  },
  {
    fn: async () => {
      // end-to-end: verdicts are merged into the coverage map, include/exclude
      // still apply, and a passing file reports 100% in the text report
      const root = makeTree('merge')
      try {
        fs.writeFileSync(
          path.join(root, 'src', 'good.d.ts'),
          'export interface A { x: number }\n',
          'utf8',
        )
        fs.writeFileSync(
          path.join(root, 'src', 'bad.d.ts'),
          'export interface B {\n  y: string\n}\nexport type C = 1\n',
          'utf8',
        )
        fs.writeFileSync(path.join(root, 'src', 'skipped.d.ts'), 'export type D = 1\n', 'utf8')
        fs.mkdirSync(path.join(root, 'test'), { recursive: true })
        fs.writeFileSync(path.join(root, 'test', 'excluded.d.ts'), 'export type E = 1\n', 'utf8')

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        const dtsResultsFile = path.join(tempDir, 'dts-coverage.json')
        fs.writeFileSync(
          dtsResultsFile,
          JSON.stringify({
            version: 1,
            files: [
              { file: path.join(root, 'src', 'good.d.ts'), pass: true },
              { file: path.join(root, 'src', 'bad.d.ts'), pass: false },
              { file: path.join(root, 'src', 'skipped.d.ts'), pass: true },
              { file: path.join(root, 'test', 'excluded.d.ts'), pass: true },
            ],
          }),
          'utf8',
        )

        const opts = {
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: ['test', '**/*.d.ts', '**/skipped.d.ts'],
          extensions: ['.js', '.ts'],
          dtsResultsFile,
        }

        const files = await buildCoverageMap(opts)
        const names = [...files.keys()].map(k => path.basename(k)).sort()
        const good = files.get(path.join(root, 'src', 'good.d.ts'))
        const bad = files.get(path.join(root, 'src', 'bad.d.ts'))
        const report = printTextReport(files, { print: false })

        return {
          names,
          goodStatements: Object.values(good?.s ?? {}),
          goodLines: good ? Object.keys(good.statementMap).length : 0,
          badStatements: Object.values(bad?.s ?? {}),
          reportHasHundred: report.includes('100'),
        }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (res: {
      names: string[]
      goodStatements: number[]
      goodLines: number
      badStatements: number[]
      reportHasHundred: boolean
    }) =>
      has.properties({
        // the excluded test/ and skipped.d.ts files are dropped, the rest kept
        names: is.deep.equal(['bad.d.ts', 'good.d.ts']),
        goodStatements: is.deep.equal([1]),
        goodLines: 1,
        // bad.d.ts is 4 lines (3 content + trailing newline is not counted)
        badStatements: is.deep.equal([0, 0, 0, 0]),
        reportHasHundred: true,
      })(res),
    info: 'passing verdicts report 100%, failing ones 0%, excludes still apply',
  },
  {
    fn: async () => {
      // no verdict file (e.g. MAGIC_TEST_SKIP_DTS_TESTS=1): nothing changes
      const root = makeTree('nofile')
      try {
        fs.writeFileSync(path.join(root, 'src', 'a.d.ts'), 'export type A = 1\n', 'utf8')
        const files = await buildCoverageMap({
          tempDir: path.join(root, 'cov'),
          cwd: root,
          include: ['src'],
          exclude: ['test', '**/*.d.ts'],
          extensions: ['.js', '.ts'],
          all: true,
          dtsResultsFile: path.join(root, 'cov', 'dts-coverage.json'),
        })
        return [...files.keys()]
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (keys: string[]) => is.len.eq(0)(keys),
    info: 'without a verdict file no .d.ts entries appear (all: true still skips them)',
  },
] satisfies Test[]

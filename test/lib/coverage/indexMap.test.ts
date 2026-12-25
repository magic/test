import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import { buildCoverageMap } from '#lib/coverage/index.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

const makeTree = (name: string): string => {
  const root = path.join('/tmp', `magic-test-covindex-${name}-${Date.now()}`)
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(path.join(root, 'src', 'lib'), { recursive: true })
  return root
}

/** a source map mapping generated line 1 col 0 to original line 1 col 0 */
const MAP = { version: 3, sources: ['../orig.ts'], mappings: 'AAAA', names: [] }

const writeScript = (file: string, source: string, mapRef: string): void => {
  fs.writeFileSync(file, `${source}\n//# sourceMappingURL=${mapRef}\n`, 'utf8')
}

export default [
  {
    fn: async () => {
      const root = makeTree('external')
      try {
        const generated = path.join(root, 'src', 'lib', 'gen.js')
        writeScript(generated, 'export const a = 1', 'gen.js.map')
        fs.writeFileSync(
          path.join(root, 'src', 'lib', 'gen.js.map'),
          JSON.stringify({ ...MAP, sources: ['../orig.ts'] }),
          'utf8',
        )
        fs.writeFileSync(path.join(root, 'src', 'orig.ts'), 'export const a = 1\n', 'utf8')

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              {
                scriptId: '1',
                url: `file://${generated}`,
                functions: [
                  {
                    functionName: 'a',
                    ranges: [{ startOffset: 0, endOffset: 18, count: 1 }],
                    isBlockCoverage: true,
                  },
                ],
              },
            ],
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: ['test'],
          extensions: ['.js', '.ts'],
        })
        return [...files.keys()].map(k => path.relative(root, k)).sort()
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    // the map points at ../orig.ts, so the report is keyed by the ORIGINAL
    expect: (paths: string[]) => is.deep.equal(paths)(['src/orig.ts']),
    info: 'an adjacent .map file is used when the source-map cache has no entry',
  },
  {
    fn: async () => {
      const root = makeTree('inline')
      try {
        const generated = path.join(root, 'src', 'inline.js')
        const map = { ...MAP, sources: ['inline.ts'] }
        const encoded = Buffer.from(JSON.stringify(map), 'utf8').toString('base64')
        writeScript(
          generated,
          'export const b = 2',
          `data:application/json;charset=utf-8;base64,${encoded}`,
        )

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              {
                scriptId: '1',
                url: `file://${generated}`,
                functions: [
                  {
                    functionName: 'b',
                    ranges: [{ startOffset: 0, endOffset: 18, count: 3 }],
                    isBlockCoverage: true,
                  },
                ],
              },
            ],
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: [],
          extensions: ['.js'],
        })
        const fc = files.get(generated)
        return { keys: [...files.keys()], hasFile: fc !== undefined, all: fc?.all }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: has.properties({ hasFile: true, all: false }),
    info: 'an inline base64 source map is decoded and used',
  },
  {
    fn: async () => {
      const root = makeTree('brokenmap')
      try {
        const generated = path.join(root, 'src', 'broken.js')
        // inline map that is not valid json
        const encoded = Buffer.from('not json', 'utf8').toString('base64')
        writeScript(
          generated,
          'export const c = 3',
          `data:application/json;charset=utf-8;base64,${encoded}`,
        )
        // and a reference to a map file that does not exist
        fs.writeFileSync(
          path.join(root, 'src', 'dangling.js'),
          'export const d = 4\n//# sourceMappingURL=missing.js.map\n',
          'utf8',
        )

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              { scriptId: '1', url: `file://${generated}`, functions: [] },
              {
                scriptId: '2',
                url: `file://${path.join(root, 'src', 'dangling.js')}`,
                functions: [],
              },
            ],
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: [],
          extensions: ['.js'],
        })
        return [...files.keys()].map(k => path.basename(k)).sort()
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (names: string[]) => is.deep.equal(names)(['broken.js', 'dangling.js']),
    info: 'broken or missing source maps fall back to reporting the file itself',
  },
  {
    fn: async () => {
      // --all adds 0% entries for files that were never loaded
      const root = makeTree('all')
      try {
        fs.writeFileSync(path.join(root, 'src', 'loaded.js'), 'export const x = 1\n', 'utf8')
        fs.writeFileSync(path.join(root, 'src', 'never.js'), 'export const y = 2\n', 'utf8')
        fs.writeFileSync(path.join(root, 'src', 'skip.test.js'), 'export const z = 3\n', 'utf8')

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              {
                scriptId: '1',
                url: `file://${path.join(root, 'src', 'loaded.js')}`,
                functions: [
                  {
                    functionName: 'x',
                    ranges: [{ startOffset: 0, endOffset: 19, count: 1 }],
                    isBlockCoverage: true,
                  },
                ],
              },
            ],
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: ['**/*.test.js'],
          extensions: ['.js'],
          all: true,
        })
        const names = [...files.keys()].map(k => path.basename(k)).sort()
        const never = files.get(path.join(root, 'src', 'never.js'))
        return {
          names,
          neverAll: never?.all,
          neverStatements: Object.values(never?.s ?? {}),
        }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (res: { names: string[]; neverAll: boolean; neverStatements: number[] }) =>
      has.properties({
        names: is.deep.equal(['loaded.js', 'never.js']),
        neverAll: true,
        neverStatements: is.arr,
      })(res),
    info: '--all adds zeroed entries for files that were never loaded',
  },
  {
    fn: async () => {
      // excludeAfterRemap drops files whose *original* path is excluded
      const root = makeTree('afterremap')
      try {
        const generated = path.join(root, 'src', 'gen.js')
        fs.writeFileSync(
          path.join(root, 'src', 'gen.js.map'),
          JSON.stringify({ ...MAP, sources: ['../test/orig.ts'] }),
          'utf8',
        )
        writeScript(generated, 'export const a = 1', 'gen.js.map')
        // the mapped original lives under an excluded directory
        fs.mkdirSync(path.join(root, 'test'), { recursive: true })
        fs.writeFileSync(path.join(root, 'test', 'orig.ts'), 'export const a = 1\n', 'utf8')
        fs.writeFileSync(path.join(root, 'src', 'keep.js'), 'export const k = 1\n', 'utf8')

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              { scriptId: '1', url: `file://${generated}`, functions: [] },
              {
                scriptId: '2',
                url: `file://${path.join(root, 'src', 'keep.js')}`,
                functions: [],
              },
            ],
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: ['test'],
          extensions: ['.js', '.ts'],
          excludeAfterRemap: true,
        })
        return [...files.keys()].map(k => path.basename(k)).sort()
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (names: string[]) => is.deep.equal(names)(['keep.js']),
    info: 'excludeAfterRemap drops files whose remapped original path is excluded',
  },
  {
    fn: async () => {
      // non-absolute script urls are skipped, and a missing temp dir is fine
      const root = makeTree('relative')
      try {
        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              { scriptId: '1', url: 'src/relative.js', functions: [] },
              { scriptId: '2', url: 'not-a-url', functions: [] },
            ],
          }),
          'utf8',
        )
        const withRelative = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: [],
          extensions: ['.js'],
        })
        const missing = await buildCoverageMap({
          tempDir: path.join(root, 'nope'),
          cwd: root,
          include: ['src'],
          exclude: [],
          extensions: ['.js'],
        })
        return { relative: [...withRelative.keys()], missing: [...missing.keys()] }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: (res: { relative: string[]; missing: string[] }) =>
      has.properties({ relative: is.len.eq(0), missing: is.len.eq(0) })(res),
    info: 'relative script urls are skipped and a missing coverage dir yields nothing',
  },
  {
    fn: async () => {
      // a source-map-cache entry with lineLengths rebuilds the generated source
      const root = makeTree('linelengths')
      try {
        const generated = path.join(root, 'src', 'cached.js')
        fs.writeFileSync(generated, 'export const a = 1\nexport const b = 2\n', 'utf8')

        const tempDir = path.join(root, 'cov')
        fs.mkdirSync(tempDir, { recursive: true })
        fs.writeFileSync(
          path.join(tempDir, 'coverage-1.json'),
          JSON.stringify({
            result: [
              {
                scriptId: '1',
                url: `file://${generated}`,
                functions: [
                  {
                    functionName: 'a',
                    ranges: [{ startOffset: 0, endOffset: 18, count: 1 }],
                    isBlockCoverage: true,
                  },
                ],
              },
            ],
            'source-map-cache': {
              [generated]: {
                lineLengths: [18, 18],
                data: { ...MAP, sources: ['cached.ts'] },
                url: null,
              },
            },
          }),
          'utf8',
        )

        const files = await buildCoverageMap({
          tempDir,
          cwd: root,
          include: ['src'],
          exclude: [],
          extensions: ['.js', '.ts'],
        })
        const fc = files.get(generated)
        return { hasFile: fc !== undefined, path: fc ? path.basename(fc.path) : null }
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
    expect: has.properties({ hasFile: true }),
    info: 'source-map-cache lineLengths rebuild the generated source for remapping',
  },
] satisfies Test[]

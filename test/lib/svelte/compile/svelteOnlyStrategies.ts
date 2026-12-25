import type { Test } from '#src/types.js'

import path from 'node:path'

import fs from '@magic/fs'

import {
  isNodeModulesPath,
  maybeOnDemandBarrel,
  resolveSvelteOnlyImport,
} from '#src/lib/svelte/compile/resolveAndCompileImport/svelteOnly.js'

/**
 * The svelte-only-package strategies of the import resolver: the skip-
 * processing shape for svelte-only PACKAGES, the compiled-export shape for
 * svelte-only FILES, and the MAGIC_TEST_LAZY_BARREL on-demand minimal barrel
 * (both entry points).
 */

const FIXTURE_ROOT = path.join(process.cwd(), 'node_modules', '@magic-test-lazy')
const BARREL = path.join(FIXTURE_ROOT, 'barrel.js')
const SPEC = '@magic-test-lazy/barrel.js'

const WIDGET = `<script>
  let { name = 'world' } = $props()
</script>
<p>hello {name}</p>
`

const beforeAll = async (): Promise<void> => {
  await fs.mkdir(FIXTURE_ROOT, { recursive: true })
  await fs.writeFile(
    path.join(FIXTURE_ROOT, 'package.json'),
    JSON.stringify({ name: '@magic-test-lazy', version: '1.0.0', type: 'module' }),
  )
  await fs.writeFile(path.join(FIXTURE_ROOT, 'A.svelte'), WIDGET)
  await fs.writeFile(path.join(FIXTURE_ROOT, 'B.svelte'), WIDGET)
  await fs.writeFile(
    BARREL,
    "export { default as A } from './A.svelte'\nexport { default as B } from './B.svelte'\n",
  )
  await fs.writeFile(path.join(FIXTURE_ROOT, 'plain.js'), 'export const plain = 1\n')
}

const afterAll = async (): Promise<void> => {
  await fs.rm(FIXTURE_ROOT, { recursive: true, force: true })
}

/** Run fn with MAGIC_TEST_LAZY_BARREL forced to the given value (restored after). */
const withLazyBarrel = async <T>(value: string | undefined, fn: () => Promise<T>): Promise<T> => {
  const prev = process.env.MAGIC_TEST_LAZY_BARREL
  if (value === undefined) {
    delete process.env.MAGIC_TEST_LAZY_BARREL
  } else {
    process.env.MAGIC_TEST_LAZY_BARREL = value
  }
  try {
    return await fn()
  } finally {
    if (prev === undefined) {
      delete process.env.MAGIC_TEST_LAZY_BARREL
    } else {
      process.env.MAGIC_TEST_LAZY_BARREL = prev
    }
  }
}

export default {
  beforeAll,
  afterAll,
  tests: [
    {
      fn: () => [isNodeModulesPath('/x/node_modules/y/index.js'), isNodeModulesPath('/x/src/y.js')],
      expect: (v: unknown[]) => v[0] === true && v[1] === false,
      info: 'isNodeModulesPath detects node_modules segments only',
    },
    {
      fn: () =>
        resolveSvelteOnlyImport(
          { resolvedPath: null, isSvelteOnly: false },
          'some-pkg',
          process.cwd(),
          [],
          undefined,
        ),
      expect: null,
      info: 'a non-svelte-only resolution returns null (caller falls through)',
    },
    {
      fn: () =>
        resolveSvelteOnlyImport(
          {
            resolvedPath: path.join(FIXTURE_ROOT, 'A.svelte'),
            isSvelteOnly: true,
            isSvelteOnlyPackage: true,
          },
          '@magic-test-lazy/A.svelte',
          process.cwd(),
          [],
          undefined,
        ),
      expect: (r: { url: string | null; skipProcessing: boolean } | null) =>
        r !== null && r.skipProcessing === true && r.url === null,
      info: 'a svelte-only PACKAGE keeps the bare import (skipProcessing, no stub)',
    },
    {
      fn: () =>
        resolveSvelteOnlyImport(
          {
            resolvedPath: path.join(FIXTURE_ROOT, 'A.svelte'),
            isSvelteOnly: true,
            isSvelteOnlyPackage: false,
          },
          './A.svelte',
          FIXTURE_ROOT,
          [],
          undefined,
        ),
      expect: (r: { url: string | null } | null) =>
        r !== null && typeof r.url === 'string' && r.url.startsWith('file://'),
      info: 'a svelte-only FILE compiles and returns the compiled URL',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          resolveSvelteOnlyImport(
            {
              resolvedPath: BARREL,
              isSvelteOnly: true,
              isSvelteOnlyPackage: false,
            },
            SPEC,
            FIXTURE_ROOT,
            [],
            `import { A } from '${SPEC}'\nconsole.log(A)\n`,
          ),
        ),
      expect: (r: { url: string | null } | null) =>
        r !== null && typeof r.url === 'string' && r.url.length > 0,
      info: 'MAGIC_TEST_LAZY_BARREL=1 points a svelte-only import at the minimal barrel',
    },
    {
      fn: () => maybeOnDemandBarrel(null, process.cwd(), undefined, 'x'),
      expect: null,
      info: 'maybeOnDemandBarrel: no entry path, no barrel',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(
            path.join(process.cwd(), 'src', 'index.js'),
            process.cwd(),
            undefined,
            'x',
          ),
        ),
      expect: null,
      info: 'maybeOnDemandBarrel: non-node_modules entries are left eager',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(path.join(FIXTURE_ROOT, 'A.svelte'), process.cwd(), undefined, 'x'),
        ),
      expect: null,
      info: 'maybeOnDemandBarrel: non-.js/.mjs entries are left eager',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(path.join(FIXTURE_ROOT, 'ghost.js'), process.cwd(), undefined, 'x'),
        ),
      expect: null,
      info: 'maybeOnDemandBarrel: missing entries are left eager',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(
            path.join(FIXTURE_ROOT, 'plain.js'),
            process.cwd(),
            "import { A } from '@magic-test-lazy/barrel.js'\n",
            SPEC,
          ),
        ),
      expect: null,
      info: 'maybeOnDemandBarrel: a non-svelte barrel is left eager',
    },
    {
      fn: () =>
        withLazyBarrel('1', () => maybeOnDemandBarrel(BARREL, FIXTURE_ROOT, undefined, SPEC)),
      expect: null,
      info: 'maybeOnDemandBarrel: without source code there is nothing to rewrite',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(
            BARREL,
            FIXTURE_ROOT,
            `import * as all from '${SPEC}'\nconsole.log(all)\n`,
            SPEC,
          ),
        ),
      expect: null,
      info: 'maybeOnDemandBarrel: namespace imports are not pure named — left eager',
    },
    {
      fn: () =>
        withLazyBarrel('1', () =>
          maybeOnDemandBarrel(
            BARREL,
            FIXTURE_ROOT,
            `import { A } from '${SPEC}'\nconsole.log(A)\n`,
            SPEC,
          ),
        ),
      expect: (url: string | null) => typeof url === 'string' && url.length > 0,
      info: 'maybeOnDemandBarrel: a pure named import gets the minimal barrel',
    },
  ] satisfies Test[],
} satisfies { beforeAll: () => Promise<void>; afterAll: () => Promise<void>; tests: Test[] }

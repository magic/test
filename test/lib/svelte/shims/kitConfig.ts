import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import {
  extractKitBlock,
  scrapeKitString,
  scrapeKitValue,
} from '#src/lib/svelte/shims/$app/kitConfig.js'

/**
 * Shared vite.config kit-block scraping for the $app shims
 * (OPEN_ISSUES §7 P1.2).
 *
 * The old extraction was `kit:\s*\{([\s\S]*?)\}` — a non-greedy capture that
 * stops at the FIRST inner `}`, so any nested object truncated the block and
 * silently dropped every key after it. The replacement is brace-balanced and
 * string-aware.
 */
export default [
  {
    fn: () => extractKitBlock(`defineConfig({ kit: { version: '1.0' } })`),
    expect: has.string("version: '1.0'"),
    info: 'simple kit block extracts its inner text',
  },
  {
    fn: () =>
      extractKitBlock(
        `defineConfig({ kit: { adapter: adapter(), files: { routes: 'src/routes' }, version: '2.0' } })`,
      ),
    expect: has.string("routes: 'src/routes'", "version: '2.0'"),
    info: 'REGRESSION (P1.2): nested objects no longer truncate the block — keys after the first inner } survive',
  },
  {
    fn: () => extractKitBlock(`defineConfig({ kit: { str: '}', version: '3' } })`),
    expect: has.string("str: '}'", "version: '3'"),
    info: 'braces inside strings do not unbalance the scan (the old regex stopped at the } inside the string)',
  },
  {
    fn: () => extractKitBlock(`export default { kit: { a: 1 } }`),
    expect: null,
    info: 'no defineConfig → null (the shims fall back to defaults)',
  },
  {
    fn: () => extractKitBlock(`defineConfig({ kit: { a: 1`),
    expect: null,
    info: 'unbalanced braces → null instead of a truncated block',
  },
  {
    fn: () => {
      const block =
        extractKitBlock(`defineConfig({ kit: { mydev: 'x', dev: true, version: '1.2.3' } })`) ?? ''
      return {
        dev: scrapeKitValue(block, 'dev'),
        version: scrapeKitString(block, 'version'),
        missing: scrapeKitValue(block, 'nope') ?? 'ABSENT',
      }
    },
    expect: has.properties({
      dev: 'true',
      version: '1.2.3',
      missing: 'ABSENT',
    }),
    info: 'scrapeKitValue returns the raw token, scrapeKitString strips quotes, absent keys are undefined — and the \\b guard does not match dev inside mydev:',
  },
  {
    fn: () => scrapeKitString(" base: '/my-base', ", 'base'),
    expect: '/my-base',
    info: 'scrapeKitString strips one quote layer; unquoted tokens pass through',
  },
] satisfies Test[]

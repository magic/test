import type { TestCase } from '#src/types.js'

import { SVELTE_IMPORT_REGEX } from '#lib/svelte/constants.js'

// The regex is /g, so lastIndex state leaks between uses — reset it in a
// fresh call for every case, mirroring how the compile pipeline uses it.
const matches = (code: string): string[][] => {
  SVELTE_IMPORT_REGEX.lastIndex = 0
  const out: string[][] = []
  for (const m of code.matchAll(SVELTE_IMPORT_REGEX)) {
    out.push([m[1] ?? '', m[2] ?? ''])
  }
  return out
}

export default [
  {
    fn: () => matches(`import { Button } from './Button.svelte'`),
    expect: [['{ Button }', './Button.svelte']],
    info: 'matches a named import',
  },
  {
    fn: () => matches(`import Button from './Button.svelte'`),
    expect: [['Button', './Button.svelte']],
    info: 'matches a default import',
  },
  {
    fn: () => matches(`import * as NS from './barrel.svelte.js'`),
    expect: [['* as NS', './barrel.svelte.js']],
    info: 'matches a namespace import',
  },
  {
    fn: () => matches(`import { A } from 'a'\nimport B from 'b'`),
    expect: [
      ['{ A }', 'a'],
      ['B', 'b'],
    ],
    info: 'matches multiple imports across lines',
  },
  {
    fn: () => matches(`const x = 1`),
    expect: [],
    info: 'matches nothing without imports',
  },
  {
    fn: () => matches(`import { A } from "double-quoted"`),
    expect: [['{ A }', 'double-quoted']],
    info: 'accepts double-quoted specifiers',
  },
  {
    fn: () => {
      const first = matches(`import { A } from 'a'`)
      const second = matches(`import { A } from 'a'`)
      return first.length === second.length && second.length === 1
    },
    expect: true,
    info: 'lastIndex is reset per call (reusable /g regex)',
  },
] satisfies TestCase[]

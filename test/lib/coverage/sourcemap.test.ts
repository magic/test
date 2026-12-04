import type { TestCase } from '#src/types.js'

import {
  GREATEST_LOWER_BOUND,
  LEAST_UPPER_BOUND,
  decodeSourceMap,
  originalPositionFor,
  generatedPositionFor,
  originalPositionTryBoth,
  originalEndPositionFor,
} from '#lib/coverage/sourcemap.js'
import { has } from '#lib/has.js'
import { is } from '#src/index.js'

export default [
  {
    fn: () => ({ GREATEST_LOWER_BOUND, LEAST_UPPER_BOUND }),
    expect: has.properties({
      GREATEST_LOWER_BOUND: 1,
      LEAST_UPPER_BOUND: 0,
    }),
    info: 'GREATEST_LOWER_BOUND and LEAST_UPPER_BOUND constants',
  },
  {
    fn: () => ({
      decodeSourceMap,
      originalPositionFor,
      generatedPositionFor,
      originalPositionTryBoth,
      originalEndPositionFor,
    }),
    expect: has.properties({
      decodeSourceMap: is.fn,
      originalPositionFor: is.fn,
      generatedPositionFor: is.fn,
      originalPositionTryBoth: is.fn,
      originalEndPositionFor: is.fn,
    }),
    info: 'sourcemap position helpers are exported as functions',
  },
] satisfies TestCase[]

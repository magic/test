import type { Test } from '#src/types.js'

import { expectedArguments } from '#lib/expectedArguments.js'

// The TS loader re-emits arrow sources with parens, so paren-less shapes can't
// be written by hand. expectedArguments only reads fn.toString(), so stubbing
// toString pins the parser branch for a given function source without eval.
const fnWithSource = (source: string): unknown => {
  const fn = () => {}
  fn.toString = () => source
  return fn
}

export default [
  // No arguments
  {
    fn: () => expectedArguments(),
    expect: [],
    info: 'expectedArguments() returns empty array',
  },
  // null argument
  {
    fn: () => expectedArguments(null),
    expect: [],
    info: 'expectedArguments(null) returns empty array',
  },
  // undefined argument
  {
    fn: () => expectedArguments(undefined),
    expect: [],
    info: 'expectedArguments(undefined) returns empty array',
  },
  // non-function argument
  {
    fn: () => expectedArguments(42),
    expect: [],
    info: 'expectedArguments(42) returns empty array',
  },
  // string argument
  {
    fn: () => expectedArguments('not a function'),
    expect: [],
    info: 'expectedArguments("not a function") returns empty array',
  },
  // object argument
  {
    fn: () => expectedArguments({}),
    expect: [],
    info: 'expectedArguments({}) returns empty array',
  },
  // arrow function with no params
  {
    fn: () => expectedArguments(() => {}),
    expect: [],
    info: 'expectedArguments(() => {}) returns empty array',
  },
  // arrow function with single param
  {
    fn: () => expectedArguments((x: unknown) => x),
    expect: ['x'],
    info: 'expectedArguments(x => x) returns ["x"]',
  },
  // arrow function with multiple params
  {
    fn: () => expectedArguments((_a: unknown, _b: unknown) => {}),
    expect: ['_a', '_b'],
    info: 'expectedArguments((a, b) => {}) returns ["a", "b"]',
  },
  // arrow function with single param returning expression
  {
    fn: () => expectedArguments((x: number) => x + 1),
    expect: ['x'],
    info: 'expectedArguments(x => x + 1) returns ["x"]',
  },
  // arrow function with two params returning expression
  {
    fn: () => expectedArguments((a: number, b: number) => a + b),
    expect: ['a', 'b'],
    info: 'expectedArguments((a, b) => a + b) returns ["a", "b"]',
  },
  // arrow function with underscore-prefixed param (not stripped for regular params)
  {
    fn: () =>
      expectedArguments((_a: unknown, b: unknown) => {
        return b
      }),
    expect: ['_a', 'b'],
    info: 'expectedArguments((_a, b) => {}) keeps _ prefix for regular params',
  },
  // arrow function with double underscore-prefixed param
  {
    fn: () =>
      expectedArguments((__a: unknown, b: unknown) => {
        return b
      }),
    expect: ['__a', 'b'],
    info: 'expectedArguments((__a, b) => {}) keeps __ prefix for regular params',
  },
  // regular function expression
  {
    fn: () =>
      expectedArguments(function (a: number, b: number) {
        return a + b
      }),
    expect: ['a', 'b'],
    info: 'expectedArguments(function(a, b) {}) returns ["a", "b"]',
  },
  // regular function with no params
  {
    fn: () => expectedArguments(function () {}),
    expect: [],
    info: 'expectedArguments(function() {}) returns empty array',
  },
  // arrow function with default param
  {
    fn: () =>
      expectedArguments((a = 1, b: number) => {
        return a + b
      }),
    expect: ['a = 1', 'b'],
    info: 'expectedArguments((a = 1, b) => {}) includes default value',
  },
  // arrow function with rest param
  {
    fn: () => expectedArguments((..._args: unknown[]) => {}),
    expect: ['..._args'],
    info: 'expectedArguments((...args) => {}) returns ["...args"]',
  },
  // arrow function with single char param
  {
    fn: () => expectedArguments((a: unknown) => a),
    expect: ['a'],
    info: 'expectedArguments(a => a) returns ["a"]',
  },
  // arrow function with multi-char param
  {
    fn: () =>
      expectedArguments((foo: unknown, bar: unknown) => {
        return [foo, bar]
      }),
    expect: ['foo', 'bar'],
    info: 'expectedArguments((foo, bar) => {}) returns ["foo", "bar"]',
  },
  // arrow function with whitespace
  {
    fn: () =>
      expectedArguments((a: number, b: number) => {
        return a + b
      }),
    expect: ['a', 'b'],
    info: 'expectedArguments(( a , b ) => {}) trims whitespace',
  },
  // native function (toString is [native code], empty arg list)
  {
    fn: () => expectedArguments(Math.max),
    expect: [],
    info: 'expectedArguments(Math.max) returns [] (native code has no parseable params)',
  },
  // bound function (toString carries no param list at all)
  {
    fn: () => expectedArguments(Math.max.bind(null)),
    expect: [],
    info: 'expectedArguments of a bound native returns []',
  },
  // The paren-less arrow shape (x => x) is unreachable from hand-written
  // source through the TS loader (it re-emits parens), so fnWithSource pins it:
  // no '(' in the source means the split('=>') branch runs.
  {
    fn: () => expectedArguments(fnWithSource('x => x')),
    expect: ['x'],
    info: 'paren-less arrow (x => x) takes the no-paren split branch',
  },
  {
    fn: () => expectedArguments(fnWithSource('async x => x')),
    expect: ['async x'],
    info: 'async paren-less arrow keeps the async prefix in the param list (pins current output)',
  },
  // Destructured params: the underscore-stripping branches. NOTE: the arg
  // list is cut at the FIRST ')' — a param list with an inner ')' (e.g.
  // default arrows) would lose its tail; these pin the current rendering.
  {
    fn: () => expectedArguments(fnWithSource('([_a, b]) => b')),
    expect: ['[a', 'b]'],
    info: 'array-destructured param: [_a renders as [a, the rest keeps its bracket',
  },
  {
    fn: () => expectedArguments(fnWithSource('({_a, b}) => b')),
    expect: ['{a', 'b}'],
    info: 'object-destructured param: {_a renders as {a',
  },
  {
    fn: () => expectedArguments(fnWithSource('([a, _b]) => a')),
    expect: ['[a', '_b]'],
    info: 'stripping only applies to the bracketed first element, not later ones',
  },
  {
    // an inner ')' (a default arrow) truncates the param list — pins the cut
    fn: () => expectedArguments(fnWithSource('([_a], c = () => 1) => c')),
    expect: ['[a]', 'c = ('],
    info: 'the arg list is cut at the FIRST ) — an inner arrow default truncates mid-param',
  },
] satisfies Test[]

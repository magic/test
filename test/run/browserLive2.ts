import is from '@magic/types'

// Second browser-mode file — exists so a full `t` run exercises PARALLEL
// browser pages (two files -> two pages in flight at once) through the CDP
// driver's per-session event routing. Opt-in: `browser: true`.
export default [
  {
    name: 'browserLive2: number predicate passes in Chromium',
    fn: () => is.number(7),
    expect: true,
    browser: true,
  },
  {
    name: 'browserLive2: suite-level browser inheritance',
    tests: [
      {
        name: 'inherited leaf 1',
        fn: () => 'a' + 'b',
        expect: 'ab',
      },
      {
        name: 'inherited leaf 2',
        fn: () => [1, 2].map(n => n * 2),
        expect: [2, 4],
      },
    ],
    browser: true,
  },
]

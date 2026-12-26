import is from '@magic/types'

import { browserOnly } from '#src/run/browser/filter.js'

// Live browser-mode check: these leaves run in real Chromium via the runner
// wiring (run.ts -> runBrowserFiles). Kept as a permanent regression test for
// the browser path (opt-in: `browser: true` — no browser, no launch).
export default [
  {
    name: 'browser-live: string predicate passes in Chromium',
    fn: () => is.string('hello'),
    expect: true,
    browser: true,
  },
  {
    name: 'browser-live: deep equal via object expectation',
    fn: () => ({ a: [1, 2, 3], b: { c: true } }),
    expect: { a: [1, 2, 3], b: { c: true } },
    browser: true,
  },
  {
    name: 'browser-live: async fn + runs',
    fn: async () => await Promise.resolve(42),
    expect: 42,
    runs: 2,
    browser: true,
  },
  {
    name: 'browser-live: DOM available in Chromium',
    fn: () => document.createElement('div').tagName,
    expect: 'DIV',
    browser: true,
  },
  {
    // A real src/ module imported AND executed in the browser — this is what
    // makes the file show up in the coverage report (via the CDP Profiler +
    // the inline source map the file server serves with every TS module).
    name: 'browser-live: src module import + execution',
    fn: () => browserOnly([{ fn: () => 1, browser: true }, { fn: () => 2 }]) as unknown[],
    expect: (r: unknown[]) => Array.isArray(r) && r.length === 1,
    browser: true,
  },
  // node leaf in the same file: proves the partition splits one file in two
  {
    name: 'browser-live: node leaf stays on node',
    fn: () => typeof process !== 'undefined',
    expect: true,
  },
]
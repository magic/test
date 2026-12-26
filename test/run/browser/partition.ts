import type { Test } from '#src/types.js'

import { partitionCollection } from '#src/run/browser/partition.js'

export default [
  // --- flat arrays ---------------------------------------------------------
  {
    fn: () => {
      const a = { fn: () => 1 }
      const b = { fn: () => 2 }
      const r = partitionCollection([a, b])
      const nt = r.nodeTests as unknown[]
      return (
        r.hasBrowser === false &&
        r.browserCount === 0 &&
        nt.length === 2 &&
        nt[0] === a &&
        nt[1] === b
      )
    },
    expect: true,
    info: 'flat array of node leaves: all kept by reference, no browser',
  },
  {
    fn: () => {
      const a = { fn: () => 1 }
      const b = { fn: () => 2, browser: true }
      const r = partitionCollection([a, b])
      const nt = r.nodeTests as unknown[]
      return r.hasBrowser === true && r.browserCount === 1 && nt.length === 1 && nt[0] === a
    },
    expect: true,
    info: 'flat array mixed: node leaf kept, browser leaf dropped',
  },
  {
    fn: () => {
      const r = partitionCollection([
        { fn: () => 1, browser: true },
        { fn: () => 2, browser: true },
      ])
      return (
        r.hasBrowser === true &&
        r.browserCount === 2 &&
        Array.isArray(r.nodeTests) &&
        r.nodeTests.length === 0
      )
    },
    expect: true,
    info: 'flat array all browser: nodeTests empty, hasBrowser true',
  },

  // --- suite objects ({ tests: [...] }) ------------------------------------
  {
    fn: () => {
      const r = partitionCollection({ tests: [{ fn: () => 1 }, { fn: () => 2, browser: true }] })
      return (
        r.hasBrowser === true &&
        r.browserCount === 1 &&
        !Array.isArray(r.nodeTests) &&
        (r.nodeTests as { tests: unknown[] }).tests.length === 1
      )
    },
    expect: true,
    info: 'suite object: browser leaf dropped, suite kept with node leaf',
  },
  {
    fn: () => {
      const r = partitionCollection({ browser: true, tests: [{ fn: () => 1 }, { fn: () => 2 }] })
      return (
        r.hasBrowser === true &&
        r.browserCount === 2 &&
        Array.isArray(r.nodeTests) &&
        r.nodeTests.length === 0
      )
    },
    expect: true,
    info: 'suite-level browser:true flags every leaf inside',
  },
  {
    fn: () => {
      const r = partitionCollection({
        browser: true,
        tests: [{ fn: () => 1 }, { fn: () => 2, browser: false }],
      })
      return (
        r.hasBrowser === true &&
        r.browserCount === 1 &&
        !Array.isArray(r.nodeTests) &&
        (r.nodeTests as { tests: unknown[] }).tests.length === 1
      )
    },
    expect: true,
    info: 'suite-level browser:true with a leaf opting out via browser:false',
  },

  // --- suite hooks ---------------------------------------------------------
  {
    fn: () => {
      const beforeAll = () => {}
      const afterAll = () => {}
      const r = partitionCollection({
        beforeAll,
        afterAll,
        tests: [{ fn: () => 1 }, { fn: () => 2, browser: true }],
      })
      const suite = r.nodeTests as { beforeAll?: unknown; afterAll?: unknown; tests?: unknown[] }
      return (
        suite.beforeAll === beforeAll &&
        suite.afterAll === afterAll &&
        (suite.tests as unknown[]).length === 1
      )
    },
    expect: true,
    info: 'suite beforeAll/afterAll preserved by reference when the suite keeps a node leaf',
  },
  {
    fn: () => {
      const r = partitionCollection({
        beforeAll: () => {},
        tests: [{ fn: () => 1, browser: true }],
      })
      return (
        r.hasBrowser === true &&
        Array.isArray(r.nodeTests) &&
        r.nodeTests.length === 0 &&
        !('beforeAll' in (r.nodeTests as object))
      )
    },
    expect: true,
    info: 'all-browser suite is dropped entirely (hooks do not run in node)',
  },

  // --- nested + named suites ----------------------------------------------
  {
    fn: () => {
      const nested = { tests: [{ fn: () => 1, browser: true }, { fn: () => 2 }] }
      const r = partitionCollection([nested])
      const nt = r.nodeTests as unknown[]
      const first = nt[0] as { tests?: unknown[] }
      return (
        r.hasBrowser === true &&
        r.browserCount === 1 &&
        nt.length === 1 &&
        first.tests?.length === 1
      )
    },
    expect: true,
    info: 'nested suite (a Test carrying tests) is recursed into',
  },
  {
    fn: () => {
      const r = partitionCollection({
        mySuite: [{ fn: () => 1 }, { fn: () => 2, browser: true }],
      } as never)
      return (
        r.hasBrowser === true &&
        r.browserCount === 1 &&
        !Array.isArray(r.nodeTests) &&
        (r.nodeTests as { mySuite?: unknown[] }).mySuite?.length === 1
      )
    },
    expect: true,
    info: 'named nested suites (bag of sub-suites) are recursed into',
  },
  {
    fn: () => {
      // a named nested suite that is entirely browser is dropped from the bag
      const r = partitionCollection({
        keep: [{ fn: () => 1 }],
        drop: [{ fn: () => 2, browser: true }],
      } as never)
      const bag = r.nodeTests as { keep?: unknown[]; drop?: unknown }
      return (
        r.hasBrowser === true &&
        Array.isArray(bag.keep) &&
        bag.keep.length === 1 &&
        bag.drop === undefined
      )
    },
    expect: true,
    info: 'a named nested suite with only browser leaves is removed from the bag',
  },

  // --- inheritance precedence ---------------------------------------------
  {
    fn: () => {
      // deeper suite overrides shallower; leaf overrides all
      const r = partitionCollection({
        browser: true,
        tests: [
          { browser: false, tests: [{ fn: () => 1 }] }, // suite opts its subtree out
          { fn: () => 2 }, // inherits browser:true from root
        ],
      })
      return r.hasBrowser === true && r.browserCount === 1
    },
    expect: true,
    info: 'browser resolves top-down: nearest ancestor wins, leaf overrides suite',
  },
] satisfies Test[]

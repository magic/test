export const View = () => [
  h1({ id: 'writing-tests' }, 'Writing Tests'),

  h2({ id: 'tests' }, 'Single Test'),

  p([
    'A test is a single object with fn and (optionally) expect. Test files normally',
    ' export an array of such objects. The export default { ... } examples below show',
    ' the single-test mechanics — a file can also export one test object directly,',
    ' but that is a debugging convenience: such a file only runs when selected with',
    ' the FN env var (e.g. FN=/yourFile.js t -p), and the object’s fn must be a',
    ' function (literal values like fn: true only work as array elements).',
  ]),

  Pre(`
export default { fn: true, expect: true, info: 'expect true to be true' }

// expect: true is the default and can be omitted
export default { fn: true, info: 'expect true to be true' }

// if fn is a function, expect is the returned value of the function
export default { fn: () => false, expect: false, info: 'expect true to be true' }

// if expect is a function, the return value of the test gets passed to it
export default { fn: false, expect: t => t === false, info: 'expect true to be true' }

// if fn is a promise, the resolved value will be returned
export default { fn: new Promise(r => r(true)), expect: true, info: 'promise resolves to true' }

// if expect is a promise, it will resolve before being compared to the fn return value
export default { fn: true, expect: new Promise(r => r(true)), info: 'expect is a promise' }

// callback functions can be tested easily too:
import { promise } from '@magic/test'
const fnWithCallback = (err, arg, cb) => cb(err, arg)
export default { fn: promise(cb => fnWithCallback(null, 'arg', cb)), expect: 'arg' }
`),

  h2({ id: 'tests-multiple' }, 'Multiple Tests'),

  p('Export an array (or an object of named arrays) of test objects:'),

  Pre(`
export default [
  { fn: () => true, expect: true, info: 'expect true to be true' },
  { fn: () => false, expect: false, info: 'expect false to be false' },
]
`),

  p('Or an object of named arrays:'),

  Pre(`
export default {
  multipleTests: [
    { fn: () => true, expect: true, info: 'expect true to be true' },
    { fn: () => false, expect: false, info: 'expect false to be false' },
  ]
}
`),

  p(
    'Export the tests (or a promise of them) — never a function: a function export is not expanded, the runner warns and runs 0 tests. Generate at the top level of the module instead (const tests = await gen(); export default tests) — it runs at import in every runner, and a generation failure surfaces as a named collection error.',
  ),

  h2({ id: 'tests-runs' }, 'Running Tests Multiple Times'),

  p('The runs property runs a test multiple times (each run re-invokes fn when it is a function):'),

  Pre(`
import { is } from '@magic/test'

export default [
  {
    fn: () => Math.random(),
    expect: is.number,
    runs: 5,
    info: 'runs the test 5 times and expects all returns to be numbers',
  },
]
`),

  h2({ id: 'tests-timeout' }, 'Per-Test Timeout'),

  p(
    'The timeout property overrides the timeout for a single test (ms) — resolution: the test, then --timeout / MAGIC_TEST_TIMEOUT, then the default.',
  ),

  Pre(`
export default [
  {
    fn: () => slowOperation(),
    expect: 'done',
    timeout: 10000,
    info: 'this test gets 10s instead of the run default',
  },
]
`),

  h2({ id: 'tests-types' }, 'Testing Types'),

  p([
    'Types can be compared using ',
    Link({ to: 'https://github.com/magic/types', text: '@magic/types' }),
  ]),

  p([
    '@magic/types is a full-featured type library, zero dependencies.',
    ' It is exported from this library for convenience.',
  ]),

  Pre(`
import { is } from '@magic/test'

export default [
  { fn: () => 'string',
    expect: is.string,
    info: 'test if a function returns a string'
  },
  {
    fn: () => 'string',
    expect: is.length.equal(6),
    info: 'test length of returned value'
  },
  // Testing for deep equality. simple.
  {
    fn: () => [1, 2, 3],
    expect: is.deep.equal([1, 2, 3]),
    info: 'deep compare arrays/objects for equality',
  },
  {
    fn: () => ({ key: 1 }),
    expect: is.deep.different({ value: 1 }),
    info: 'deep compare arrays/objects for difference',
  },
]
`),

  h3({ id: 'predicates-and-values' }, 'Predicates & Values Array'),

  p([
    'Combine type checks with value checks in a single expect array.',
    ' Each element is checked independently against the test result.',
    ' All must pass (AND semantics):',
  ]),

  Pre(`
import { is } from '@magic/test'

export default [
  {
    fn: () => 'wrong',
    expect: [is.string, 'wrong'],
    info: 'is a string AND equals "wrong"',
  },
  {
    fn: () => [1, 2, 3],
    expect: [is.array, [1, 2, 3]],
    info: 'is an array AND deep equals [1, 2, 3]',
  },
  {
    fn: () => ({ key: 'val' }),
    expect: [is.object, { key: 'val' }],
    info: 'is an object AND deep equals',
  },
]
`),

  p('Mix as many predicates and values as needed:'),

  Pre(`
export default {
  fn: () => 42,
  expect: [is.number, v => v > 0, 42],
  info: 'is number, is greater than 0, equals 42',
}
`),

  p([
    'Predicate elements are functions — evaluated with the test result.',
    ' Non-predicates are compared with strict equality (primitives) or deep equality (objects/arrays).',
    ' Pure value arrays without functions, like `expect: [1, 2, 3]`, still use deep equality as before.',
  ]),

  h3({ id: 'caveat' }, 'Caveat'),

  p([
    'To test that a function is a function, wrap it in another function.',
    ' Bare functions passed to fn get called.',
  ]),

  Pre(`
import { is } from '@magic/test'

const fnToTest = () => {}

export default [
  {
    fn: () => fnToTest,
    expect: is.function,
    info: 'function is a function',
  },
]
`),

  h2({ id: 'tests-typescript' }, 'TypeScript Support'),

  p(['@magic/test runs .ts test files directly — no transpilation.']),

  Pre(`
import type { Test } from '@magic/test'

export default [
  { fn: () => true, expect: true, info: 'TypeScript test works' }
] satisfies Test[]
`),

  p('This requires Node.js 22.18.0 or later.'),

  h2({ id: 'tests-promises' }, 'Promises'),

  Pre(`
import { promise, is } from '@magic/test'

export default [
  // kinda clumsy, but works. until you try handling errors.
  {
    fn: new Promise(cb => setTimeout(() => cb(true), 2000)),
    expect: true,
    info: 'handle promises',
  },
  // better!
  {
    fn: promise(cb => setTimeout(() => cb(null, true), 200)),
    expect: true,
    info: 'handle promises in a nicer way',
  },
  {
    fn: promise(cb => setTimeout(() => cb(new Error('error')), 200)),
    expect: is.error,
    info: 'handle promise errors in a nice way',
  },
]
`),

  h2({ id: 'tests-cb' }, 'Callback Functions'),

  Pre(`
import { promise, is } from '@magic/test'

const fnWithCallback = (err, arg, cb) => cb(err, arg)

export default [
  {
    fn: promise(cb => fnWithCallback(null, true, cb)),
    expect: true,
    info: 'handle callback functions as promises',
  },
  {
    fn: promise(cb => fnWithCallback(new Error('oops'), true, cb)),
    expect: is.error,
    info: 'handle callback function error as promise',
  },
]
`),

  h2({ id: 'tests-hooks' }, 'Hooks'),

  h3({}, 'Individual Test Hooks'),

  p('Run functions before and/or after individual tests:'),

  Pre(`
const after = () => {
  global.testing = 'Test has finished, cleanup.'
}

const before = () => {
  global.testing = false

  // if a function gets returned,
  // this function will be executed once the test finishes.
  return after
}

export default [
  {
    fn: () => { global.testing = 'changed in test' },
    before,
    after,
    expect: () => global.testing === 'changed in test',
  },
]
`),

  h3({ id: 'tests-suite-hooks' }, 'Suite Hooks'),

  p('Run functions before and/or after a suite of tests:'),

  Pre(`
const afterAll = () => {
  global.testing = undefined
}

const beforeAll = () => {
  global.testing = false

  // if a function gets returned,
  // this function will be executed once the test suite finishes.
  return afterAll
}

export default {
  beforeAll,
  // this is optional if beforeAll returns a function
  afterAll,
  tests: [
    {
      fn: () => { global.testing = 'changed in test' },
      expect: () => global.testing === 'changed in test',
    },
  ],
}
`),

  p([
    'Suites that use beforeAll, afterAll, beforeEach or afterEach',
    ' run in a worker, so globals are not polluted for other suites.',
  ]),

  h4({}, 'File-based Hooks'),

  p([
    'You can also create test/beforeAll.js and test/afterAll.js files',
    ' that run before/after all tests.',
  ]),

  p(
    '**Note:** These files must be placed at the **root** `test/` directory (not in subdirectories).',
  ),

  Pre(`
// test/beforeAll.js
export default () => {
  global.setup = true
  // optionally return a cleanup function
  return () => {
    global.setup = false
  }
}
`),

  Pre(`
// test/afterAll.js
export default () => {
  // cleanup after all tests
}
`),

  h3({ id: 'tests-each-hooks' }, 'beforeEach and afterEach'),

  p('Define beforeEach and afterEach hooks that run before/after each individual test:'),

  Pre(`
const beforeEach = () => {
  // Runs before each test in this suite
  global.testState = { initialized: true }
}

const afterEach = () => {
  // Runs after each test
  global.testState = null
}

export default {
  beforeEach,
  afterEach,
  tests: [
    { fn: () => global.testState.initialized, expect: true },
    { fn: () => true, expect: true },
  ],
}
`),

  h2({ id: 'tests-magic-modules' }, 'Magic Modules'),

  p([
    '@magic-modules assume all HTML tags to be globally defined.',
    ' To create those globals for your test and check if a @magic-module returns the correct markup,',
    ' just use one of those tags in your tests.',
  ]),

  Pre(`
const expect = [
  'i',
  [
    { class: 'testing' },
    'testing',
  ],
]

const props = { class: 'testing' }

export default [
  {
    fn: () => i(props, 'testing'),
    expect,
    info: 'magic/test can now test html',
  },
]
`),

  h2({ id: 'tests-browser' }, 'Browser Tests'),

  p([
    'Mark a test (or a whole suite) with ',
    'browser: true',
    ' and it runs in a real browser (Chrome/Chromium/Edge over CDP) instead of node — same fn/expect semantics, keys and messages, so results print and count exactly like node results. A node’s own value wins, otherwise it inherits the nearest ancestor suite’s value (default false).',
  ]),

  Pre(`
export default [
  // runs on node (default)
  { fn: () => 1 + 1, expect: 2 },

  // runs in real Chromium
  {
    fn: () => document.createElement('div').tagName,
    expect: 'DIV',
    browser: true,
    info: 'DOM available in a real browser',
  },

  // suite-level: every test inside inherits browser: true
  {
    tests: [
      { fn: () => window.location.protocol, expect: 'http:' },
    ],
    browser: true,
  },
]
`),

  p([
    'The runner splits each file: node leaves run on node, browser leaves run in ONE headless Chromium (parallel pages, bounded pool) over an ephemeral loopback file server (TypeScript transpiled on the fly, inline source maps; static imports, # aliases and dynamic import() with string literals are resolved). The browser phase starts with the run and runs concurrently with the node suites in a dedicated worker thread (isolated globals: the node suites’ happy-dom globals and the driver’s pristine-global swap never collide; results merge into the same summary after the node suites print). V8 coverage collected in the browser flows through the same coverage pipeline as node coverage.',
  ]),

  p([
    'Supported: nested suites, beforeAll/afterAll/beforeEach/afterEach, per-test before/after, runs, per-test timeout. Not supported (by design): component (Svelte component tests are node-only — explicit error) and __isolate (warns once, then runs).',
  ]),

  p([
    'Browser resolution: Chromium → Chrome → Edge (PATH, common install locations, Windows registry — each candidate validated with --version), plus already-downloaded caches (~/.cache/puppeteer / PUPPETEER_CACHE_DIR and ~/.cache/magic-test-browsers / MAGIC_TEST_BROWSER_CACHE — a browser installed with npx puppeteer browsers install chromium is picked up automatically). No browser found: the run fails loudly with the concrete fixes, or set --browser-missing skip (MAGIC_TEST_BROWSER_MISSING=skip). Browser-less CI: --browser-download (MAGIC_TEST_BROWSER_DOWNLOAD=1) auto-downloads a cached Chromium via @puppeteer/browsers (optional dependency; cache dir MAGIC_TEST_BROWSER_CACHE). Explicit binary: --browser <path> / MAGIC_TEST_BROWSER; page timeout: MAGIC_TEST_BROWSER_TIMEOUT (default 120000 ms). The --native runner runs browser: true tests in Chromium too.',
  ]),

  h2({ id: 'test-suites' }, 'Test Suites'),

  p('What good tests look like:'),

  ul([
    li('src and test directories have the same structure and files'),
    li('one test file per src file'),
    li('one suite per function'),
    li('one test per feature'),
  ]),

  h3({}, 'Filesystem Based Naming'),

  p('The following directory structure:'),

  Pre(`./test/
  ./suite1.js
  ./suite2.js`),

  p('yields the same result as exporting the following from ./test/index.js:'),

  Pre(`import suite1 from './suite1'
import suite2 from './suite2'

export default {
  suite1,
  suite2,
}
`),

  h3({}, 'Data Driven Naming'),

  p('Export test structure directly from index.js:'),

  Pre(`
export default {
  suite1: [
    { fn: () => true, expect: true },
  ],
  suite2: [
    { fn: () => false, expect: false },
  ],
}
`),

  h3({ id: 'tests-file-mappings' }, 'Important File Mappings'),

  p([
    'If test/index.js (or index.ts) exists, no other files will be loaded.',
    ' If test/lib/index.js exists, no other files from that subdirectory will be loaded.',
    ' Instead, the exports of those index.js will be expected to be tests.',
  ]),
]

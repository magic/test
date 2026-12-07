export const View = () => [
  h1({ id: 'test-isolation' }, 'Test Isolation'),

  p([
    '@magic/test supports test isolation to prevent tests from affecting each other.',
    ' Tests in the same suite can share state, but you can isolate them:',
  ]),

  Pre(`
export default [
  // local state is naturally isolated — no isolation needed
  {
    fn: () => {
      const state = { counter: 0 }
      state.counter++
      return state.counter
    },
    expect: 1,
    info: 'test with local state',
  },
]
`),

  h2({ id: 'isolate' }, '__isolate'),

  p(['__isolate is a **per-test property** (on the test object, not a file-level export).']),

  p([
    'The runner wraps the test in a globalThis snapshot/restore cycle:',
    ' globals the test sets are removed afterwards and the test sees the state',
    ' from before it ran. Component tests (component: property) are isolated automatically.',
  ]),

  Pre(`
export default {
  // suites with hooks run their tests sequentially, so each
  // __isolate test really starts from a fresh global state
  beforeEach: () => {},
  tests: [
    { fn: () => (global.test = 1), expect: 1, __isolate: true },
    { fn: () => global.test === undefined, expect: true, info: 'fresh global state', __isolate: true },
  ],
}
`),

  p([
    'note: a plain array suite runs its tests concurrently — a sibling that snapshots',
    ' after another synchronous test set a global still sees it. when your tests depend',
    ' on fresh globals, give the suite a beforeEach/afterEach hook (sequential execution)',
    ' or rely on worker isolation (see Worker reuse).',
  ]),

  h2({ id: 'worker-reuse' }, 'Worker reuse'),

  p([
    'a file’s isolated tests run sequentially in one shared worker by default:',
    ' the imported module graph (the expensive part) is shared, but tests in a batch',
    ' share module-level state. set MAGIC_TEST_WORKER_REUSE=0 to force one fresh',
    ' worker per test (full per-test isolation).',
  ]),

  h2({}, 'Programmatic Detection'),

  p(['suiteNeedsIsolation(tests) tells you if a suite requires isolation:']),

  Pre(`
import { suiteNeedsIsolation } from '@magic/test'

const needsIsolation = suiteNeedsIsolation(tests)
`),

  p(['for custom runners / test tooling.']),
]

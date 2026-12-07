/*
 * Object-suite fixture for the useWorkers routing test (test/run/suite.ts).
 *
 * beforeAll mutates a process global, so analyzeSuite sets useWorkers and
 * runTestObject must route the suite through the isolated worker path. The
 * suite must live in an importable file: the worker re-imports the test file
 * to get fresh closures — a programmatic inline suite cannot be re-imported.
 */

export const PROBE_KEY = '__MAGIC_TEST_ROUTE_PROBE__'

export default {
  beforeAll: () => {
    ;(globalThis as Record<PropertyKey, unknown>)[PROBE_KEY] = 1
  },
  tests: [
    {
      // Runs in the worker context: passes only if the worker-side beforeAll
      // ran against the restored pre-beforeAll snapshot.
      fn: () => (globalThis as Record<PropertyKey, unknown>)[PROBE_KEY] === 1,
      expect: true,
      name: 'probe-test',
      pkg: 'p',
      parent: '',
    },
  ],
}

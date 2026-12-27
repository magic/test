export const View = () => [
  h1({ id: 'cli' }, 'CLI & Usage'),

  h2({ id: 'cli-packagejson' }, 'package.json (recommended)'),

  p('Add the magic/test bin scripts to package.json:'),

  Pre(`
{
  "scripts": {
    "test": "t -p",
    "coverage": "t"
  },
  "devDependencies": {
    "@magic/test": "github:magic/test"
  }
}
`),

  p('Then use the npm run scripts:'),

  Pre(`
npm test
npm run coverage
`),

  h2({ id: 'cli-global' }, 'Globally (not recommended)'),

  p([
    'You can install this library globally,',
    ' but adding the dependency and scripts to package.json is better.',
  ]),

  p(['everyone sees the dependency,', ' and your shell stays free of clutter.']),

  Pre(`
npm i -g @magic/test

// run tests in production mode
t -p

// run tests and get coverage in verbose mode
t
`),

  h2({ id: 'cli-flags' }, 'CLI Flags'),

  p('Available command-line flags:'),

  ul([
    li('-p, --production, --prod - Run tests without coverage (faster)'),
    li('-l, --verbose, --loud - Show detailed output including passing tests'),
    li('-i, --include - Files to include in coverage'),
    li('-e, --exclude - Files to exclude from coverage and .d.ts type tests'),
    li(
      '-f, --filter, --files N - Run only tests under the given test/ file(s) and/or dir(s), repeatable',
    ),
    li('--shards N (alias: --shard-count) - Total number of shards to split tests across'),
    li('--shard-id N - Shard ID (0-indexed) to run'),
    li('--error-length N - Max length for error strings (default 70, 0 = no limit)'),
    li('--timeout N - Test timeout in ms (default: 30000)'),
    li('-w, --workers N - Max parallel workers (default: auto)'),
    li('-s, --slow, --timing - Show the slowest tests'),
    li(
      "--failed-only (aliases: --failures-only, --failed, --fail) - Silent except failures: no banner/progress/pass lines/coverage table, passing tests' own console output is dropped (failing tests print theirs); the final Ran N tests summary always prints (unit runner; ignored with --native)",
    ),
    li('--nice N - CPU nice value for the test process (default 10, 0 disables)'),
    li('--native - Use the native node --test runner (with coverage)'),
    li('--cache - Report the compile cache after the run (size, entries, stamps, cap)'),
    li(
      '--browser <path> - Path to a Chrome/Chromium/Edge binary for browser: true tests (default: auto-discover; env: MAGIC_TEST_BROWSER)',
    ),
    li(
      '--browser-missing <fail|skip> - What to do when no browser is found for browser: true tests: fail (default) or skip (env: MAGIC_TEST_BROWSER_MISSING)',
    ),
    li(
      '--browser-download - Auto-download a cached Chromium via @puppeteer/browsers when no browser is found (env: MAGIC_TEST_BROWSER_DOWNLOAD=1)',
    ),
    li('--help - Show help text'),
  ]),

  p(['Use --shards and --shard-id together.', ' --shard-id is 0-indexed (0 to N-1).']),

  h2({ id: 'sharding' }, 'Sharding Tests'),

  p('Run tests in parallel across multiple processes to speed up large test suites:'),

  Pre(`
# Run 4 shards, this is shard 0 (of 0-3)
t --shards 4 --shard-id 0

# Run shard 1
t --shards 4 --shard-id 1

# Combine with other flags
t -p --shards 4 --shard-id 2
`),

  p([
    'Tests are distributed with a hash of the test file path:',
    ' same file, same shard, every run.',
  ]),

  p('Add to your package.json for CI/CD:'),

  Pre(`
{
  "scripts": {
    "test": "t -p",
    "test:shard:0": "t -p --shards 4 --shard-id 0",
    "test:shard:1": "t -p --shards 4 --shard-id 1",
    "test:shard:2": "t -p --shards 4 --shard-id 2",
    "test:shard:3": "t -p --shards 4 --shard-id 3"
  }
}
`),

  p('Or use a single command to run all shards in parallel:'),

  Pre(`
# Run all 4 shards in parallel and wait for all to complete
npm run test:shard:0 & npm run test:shard:1 & npm run test:shard:2 & npm run test:shard:3 & wait
`),

  h2({ id: 'exit-codes' }, 'Exit Codes'),

  p('exit codes:'),

  p('| Exit Code | Meaning |'),
  p('| --------- | ------- |'),
  p('| 0 | All tests passed |'),
  p('| 1 | One or more tests failed, or test files failed to load |'),

  p(
    'A run that could not load one or more test files fails with 1 before any test runs: a silently dropped file would otherwise report a green suite that never executed those tests. Set MAGIC_TEST_ALLOW_PARTIAL=1 to run anyway.',
  ),

  h3({ id: 'collection-safety' }, 'Collection safety'),

  p(
    'Collecting a suite means importing every file under test/. Import concurrency, worker count and the wall-clock budgets are derived from the cgroup CPU quota / cpuset and the memory limit, because os.availableParallelism() and os.loadavg() report the HOST inside a container. An item whose budget expires while other files are still loading is extended (slow), and only a collection where nothing completes for MAGIC_TEST_STALL_TIMEOUT is aborted (stuck) - both named by file. Run with -l, -s or MAGIC_TEST_ENV_INFO=1 to see what was detected.',
  ),

  Pre(`
env: cgroup: v2 (/sys/fs/cgroup) · cpus 1.00 → 1, quota 1, affinity 16 · mem 2.0 GiB, anon 381 MiB · pressure: ok · budgets: discovery 120000ms, test 300000ms, workers 1, heap 768MiB
`),

  Pre(`
# Run tests and check exit code
npm test
echo "Exit code: $?"  # 0 = success, 1 = failure
`),

  h2({ id: 'verbose-output' }, 'Verbose Output'),

  p('The -l (or --verbose, --loud) flag enables detailed output:'),

  Pre(`
# Shows all tests including passing ones
t -l
`),

  p('What verbose mode shows:'),

  ul([
    li('All test results (not just failures)'),
    li('Individual test execution time'),
    li('Full test names with suite hierarchy'),
    li('Detailed error messages with stack traces'),
  ]),

  p('Default mode (without -l):'),

  ul([
    li('Only shows failing tests'),
    li('Shows summary only for passing suites'),
    li('Faster output for large test suites'),
  ]),

  p('Example output without -l:'),

  Pre(`
### Testing package: my-lib
/addition.js => Pass: 3/3 100%
/multiplication.js => Pass: 4/4 100%
Ran 7 tests in 12ms. Passed 7/7 100%
`),

  p('Example output with -l:'),

  Pre(`
### Testing package: my-lib
* pass: got 3 expected 3
* pass: got "hello" expected "hello"
--- /addition.js, Pass: 3/3 100% 2ms
/addition.js => Pass: 3/3 100%
--- /multiplication.js, Pass: 4/4 100% 3ms
/multiplication.js => Pass: 4/4 100%
Ran 7 tests in 12ms. Passed 7/7 100%
`),

  h2({}, '.d.ts type tests'),

  p([
    'every run also type-checks the .d.ts files of your project (the __dts__ suites in the output).',
    ' They read types from the tsconfig.json of the tested repository.',
    ' -e / --exclude applies to them too, and MAGIC_TEST_SKIP_DTS_TESTS=1 skips them.',
  ]),

  h2({ id: 'performance-tips' }, 'Performance Tips'),

  p(['see the ', Link({ to: '/cli/performance-tips/' }, 'Performance Tips'), ' page.']),

  h3({}, 'Quick Reference'),

  Pre(`
# Fast mode - no coverage
t -p

# Shard across 4 processes
t --shards 4 --shard-id 0
`),

  h2({ id: 'common-pitfalls' }, 'Common Pitfalls'),

  p(['see the ', Link({ to: '/cli/common-pitfalls/' }, 'Common Pitfalls'), ' page.']),

  h3({}, 'Quick Reference'),

  p('Avoid these common mistakes:'),

  ul([
    li('Forgetting to return in async tests'),
    li('Not wrapping callback functions'),
    li('Mutating shared state between tests'),
    li('Using the wrong equality check'),
    li('Not awaiting async operations'),
    li('Incorrect hook usage'),
  ]),
]

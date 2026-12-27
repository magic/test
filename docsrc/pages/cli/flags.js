export const View = () => [
  h1({ id: 'cli-flags-reference' }, 'CLI Flags Reference'),

  p('Available command-line flags for @magic/test:'),

  h2({}, 'Flag Reference Table'),

  Pre(
    '| Flag | Aliases | Default | Env Var | Description | Example |\n| :--- | :----- | :-----: | :------ | :---------- | :------ |\n| -p, --production, --prod |  |  |  | Run tests without coverage (faster) | t -p |\n| -l, --verbose, --loud |  |  | MAGIC_TEST_VERBOSE | Show detailed output including passing tests | t -l |\n| -i, --include | --inc |  |  | Files to include in coverage | t -i "src/*.js" |\n| -e, --exclude |  |  | MAGIC_TEST_EXCLUDE | Files to exclude from coverage and .d.ts type tests | t -e "src/test.js" |\n| -f, --filter | --files |  | MAGIC_TEST_PATHS | Run only tests under the given test/ file(s) and/or dir(s), repeatable | t -p -f test/lib/caches |\n| --shards | --shard-count |  | MAGIC_TEST_SHARDING_SHARDS | Total number of shards to split tests across | t --shards 4 --shard-id 0 |\n| --shard-id |  |  | MAGIC_TEST_SHARDING_ID | Shard ID (0-indexed) to run | t --shards 4 --shard-id 2 |\n| -s, --slow, --timing |  |  | MAGIC_TEST_TIMING | Show the slowest tests | t -s |\n| --error-length |  | 70 | MAGIC_TEST_ERROR_LENGTH | Max length for error strings (0 = no limit) | t --error-length 0 |\n| --timeout | -t, --to | 30000 | MAGIC_TEST_TIMEOUT | Test timeout in ms | t --timeout 60000 |\n| -w, --workers |  | auto | MAGIC_TEST_WORKERS | Max parallel workers (auto: max(1, min(CPUs - 2, cap)), cap 6 idle / 4 busy, load-adaptive) | t -p --workers 2 |\n| --nice |  | 10 | MAGIC_TEST_NICE | CPU nice value 0-19 for the test process (0 disables) | t --nice 5 |\n| --failed-only | --failures-only, --failed, --fail |  | MAGIC_TEST_FAILED_ONLY | Silent except failures: no banner/progress/pass lines/coverage table, passing tests\' own console output is dropped (failing tests print theirs); the final Ran N tests summary always prints (unit runner; ignored with --native) | t --failed-only --error-length 0 |\n| --native |  |  |  | Run with the native node --test runner (with coverage) | t --native |\n| --cache |  |  |  | Report the compile cache after the run (size, entries, stamps, cap) | t --cache |\n| --browser |  | auto-discover | MAGIC_TEST_BROWSER | Path to a Chrome/Chromium/Edge binary for browser: true tests (auto-discovery order: Chromium → Chrome → Edge) | t --browser /usr/bin/chromium |\n| --browser-missing |  | fail | MAGIC_TEST_BROWSER_MISSING | What to do when no browser is found for browser: true tests: fail (default) or skip | t --browser-missing skip |\n| --browser-download |  |  | MAGIC_TEST_BROWSER_DOWNLOAD | Auto-download a cached Chromium via @puppeteer/browsers when no browser is found (browsers already in the puppeteer/magic-test caches are auto-detected) | t --browser-download |\n| --help |  |  |  | Show help text | t --help |',
  ),

  h2({}, 'Flag Notes'),

  ul([
    li('--shards and --shard-id must be used together'),
    li('--shard-id is 0-indexed (0 to N-1)'),
    li('Use -p flag for faster development runs (no coverage)'),
    li('--workers controls parallel test execution'),
    li(
      '-f / --filter restricts the run to specific test/ files and/or dirs (repeatable); the auto-generated .d.ts type-check suites are skipped while a filter is active; --native does not support -f',
    ),
    li(
      '--failed-only prints only failing suites and their fail blocks - built for feeding test output to an LLM that fixes the failures; pair with --error-length 0 for untruncated error strings; the Ran N tests summary and exit codes are untouched',
    ),
    li(
      'Via npm run, option-like args like -f are swallowed by npm - prefix with --: npm run test -- -f test/lib/caches (or call t directly: npx t -p -f test/lib/caches)',
    ),
  ]),

  h2({}, 'Example Usage'),

  h3({}, 'Basic Test Run'),

  Pre(`
npm run coverage  # runs with coverage (same as npm test)

npm run test:ci  # t -p, no coverage (faster)
`),

  h3({}, 'Shard Large Test Suite'),

  Pre(`
# Run 4 shards, this is shard 0 (of 0-3)
t --shards 4 --shard-id 0

# Run shard 1
t --shards 4 --shard-id 1

# Combine with other flags
t -p --shards 4 --shard-id 2 --workers 2
`),

  h2({}, 'See Also'),

  ul([
    li([Link({ to: '/cli/' }, 'CLI & Usage'), ' - detailed usage guide']),
    li([Link({ to: '/cli/performance-tips/' }, 'Performance Tips'), ' - optimization techniques']),
    li([
      Link({ to: '/cli/sharding-cheatsheet/' }, 'CLI Sharding Cheat-Sheet'),
      ' - CI/CD examples',
    ]),
  ]),
]

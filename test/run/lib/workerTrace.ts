import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import { formatWorkerTrace, type WorkerTraceOp } from '#src/run/lib/isolation/trace.js'

const op = (over: Partial<WorkerTraceOp> = {}): WorkerTraceOp => ({
  kind: 'single',
  ms: 100,
  tests: 1,
  outcome: 'ok',
  ...over,
})

/**
 * The worker-execution trace (§6 worker-profile blind spot): isolation
 * workers terminate per round-trip so --cpu-prof never sees them; this
 * formatter is the ruler's output. Pure function — no stderr capture.
 */
export default [
  {
    fn: () => formatWorkerTrace([], 0, 0),
    expect: '',
    info: 'empty trace formats to nothing (disabled runs stay silent)',
  },
  {
    fn: () =>
      formatWorkerTrace(
        [
          op({ kind: 'single', ms: 180 }),
          op({ kind: 'single', ms: 200 }),
          op({ kind: 'batch', ms: 190, tests: 4 }),
          op({ kind: 'batch', ms: 210, tests: 4 }),
        ],
        4,
        4,
      ),
    expect: has.string(
      'spawns=4 roundTrips=4 testsViaWorkers=10 terminations=4',
      'single: n=2 tests=2',
      'batch:  n=2 tests=8',
      'avg=190ms',
      'p50=210ms',
    ),
    info: 'single vs batch split with per-kind counts, test totals and percentiles',
  },
  {
    fn: () =>
      formatWorkerTrace(
        [
          op({ outcome: 'timeout', ms: 120000 }),
          op({ outcome: 'error', ms: 5 }),
          op({ outcome: 'ok', ms: 10 }),
        ],
        3,
        3,
      ),
    expect: has.string('timeouts=1', 'bad=2', 'single: n=3'),
    info: 'timeout count surfaces separately; non-ok outcomes counted as bad',
  },
  {
    fn: () =>
      formatWorkerTrace(
        [
          op({
            kind: 'batch',
            ms: 900,
            tests: 4,
            phases: { 'spawn→boot': 100, bootstrap: 150, setup: 100, run: 20 },
          }),
          op({
            kind: 'batch',
            ms: 500,
            tests: 2,
            phases: { 'spawn→boot': 80, bootstrap: 120, setup: 50, run: 10 },
          }),
          // no phases (e.g. worker died before posting) — skipped by residual
          op({ kind: 'single', ms: 30, outcome: 'error' }),
        ],
        3,
        3,
      ),
    expect: has.string(
      'bootstrap p50=150ms',
      'spawn→boot p50=100ms',
      'residual p50=530ms',
      '(n=2)',
    ),
    info: 'phase lines aggregate per-phase p50 across ops; residual = wall − Σphases over reported ops only (ops without a phase report are skipped, not counted as full residual)',
  },
  {
    fn: () => {
      // 0-indexed nearest-rank: p50 of 1..100 → index 50 → 51; p95 → index 95 → 96
      const ms = Array.from({ length: 100 }, (_, i) => i + 1)
      const text = formatWorkerTrace(
        ms.map(m => op({ ms: m })),
        100,
        100,
      )
      return (
        has.matches(/p50=51ms/)(text) &&
        has.matches(/p95=96ms/)(text) &&
        has.matches(/max=100ms/)(text)
      )
    },
    expect: true,
    info: 'percentiles land on the expected samples of a 1..100ms distribution',
  },
] satisfies Test[]

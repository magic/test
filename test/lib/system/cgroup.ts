import type { Test } from '#src/types.js'

import {
  parseCfsQuotaV1,
  parseCpuMaxV2,
  parseCpuStat,
  parseCpusetMask,
  parseMemoryLimitV1,
  parseMemoryMaxV2,
  parseMemoryStat,
  parsePsiLine,
} from '#lib/system/cgroup.js'

const MB = 1024 * 1024

export default [
  // ---- cpu.max (cgroup v2) ----
  {
    fn: () => parseCpuMaxV2('max 100000'),
    expect: undefined,
    info: 'parseCpuMaxV2: "max" means unlimited',
  },
  {
    fn: () => parseCpuMaxV2('50000 100000'),
    expect: 0.5,
    info: 'parseCpuMaxV2: half a core',
  },
  {
    fn: () => parseCpuMaxV2('100000 100000'),
    expect: 1,
    info: 'parseCpuMaxV2: one core',
  },
  {
    fn: () => parseCpuMaxV2('150000 100000\n'),
    expect: 1.5,
    info: "parseCpuMaxV2: fractional quota keeps its fraction (floor/ceil is the caller's job)",
  },
  {
    fn: () => parseCpuMaxV2('0 100000'),
    expect: undefined,
    info: 'parseCpuMaxV2: zero quota is nonsense, not "no cpus"',
  },
  {
    fn: () => parseCpuMaxV2('100000 0'),
    expect: undefined,
    info: 'parseCpuMaxV2: zero period is nonsense',
  },
  {
    fn: () => parseCpuMaxV2(undefined),
    expect: undefined,
    info: 'parseCpuMaxV2: missing file',
  },
  {
    fn: () => parseCpuMaxV2('garbage'),
    expect: undefined,
    info: 'parseCpuMaxV2: unparsable content',
  },

  // ---- cfs quota (cgroup v1) ----
  {
    fn: () => parseCfsQuotaV1('-1', '100000'),
    expect: undefined,
    info: 'parseCfsQuotaV1: -1 is the v1 "unlimited" value',
  },
  {
    fn: () => parseCfsQuotaV1('100000', '100000'),
    expect: 1,
    info: 'parseCfsQuotaV1: one core',
  },
  {
    fn: () => parseCfsQuotaV1('200000', '50000'),
    expect: 4,
    info: 'parseCfsQuotaV1: 200000/50000 = 4 cores',
  },
  {
    fn: () => parseCfsQuotaV1('100000', undefined),
    expect: undefined,
    info: 'parseCfsQuotaV1: missing period',
  },

  // ---- cpuset masks ----
  {
    fn: () => parseCpusetMask('0-3,8'),
    expect: 5,
    info: 'parseCpusetMask: counts range plus single cpu',
  },
  {
    fn: () => parseCpusetMask('0\n'),
    expect: 1,
    info: 'parseCpusetMask: single cpu with trailing newline',
  },
  {
    fn: () => parseCpusetMask('0-3'),
    expect: 4,
    info: 'parseCpusetMask: range is inclusive',
  },
  {
    fn: () => parseCpusetMask('3-0'),
    expect: undefined,
    info: 'parseCpusetMask: reversed range is rejected',
  },
  {
    fn: () => parseCpusetMask('max'),
    expect: undefined,
    info: 'parseCpusetMask: "max" means no cpuset restriction',
  },
  {
    fn: () => parseCpusetMask(''),
    expect: undefined,
    info: 'parseCpusetMask: empty',
  },
  {
    fn: () => parseCpusetMask('cpu0'),
    expect: undefined,
    info: 'parseCpusetMask: garbage is rejected',
  },

  // ---- memory limits ----
  {
    fn: () => parseMemoryMaxV2('max'),
    expect: undefined,
    info: 'parseMemoryMaxV2: "max" is unlimited',
  },
  {
    fn: () => parseMemoryMaxV2(`${2 * 1024}MB\n`),
    expect: undefined,
    info: 'parseMemoryMaxV2: non-numeric content is ignored',
  },
  {
    fn: () => parseMemoryMaxV2(String(2 * 1024 * MB)),
    expect: 2 * 1024 * MB,
    info: 'parseMemoryMaxV2: bytes',
  },
  {
    fn: () => parseMemoryLimitV1('9223372036854771712'),
    expect: undefined,
    info: 'parseMemoryLimitV1: the kernel page-counter sentinel is unlimited',
  },
  {
    fn: () => parseMemoryLimitV1(String(512 * MB)),
    expect: 512 * MB,
    info: 'parseMemoryLimitV1: bytes',
  },
  {
    fn: () => parseMemoryLimitV1('0'),
    expect: undefined,
    info: 'parseMemoryLimitV1: zero is not a limit',
  },

  // ---- memory.stat ----
  {
    fn: () => parseMemoryStat('anon 1024\nfile 4096\nshmem 0\n', 'anon'),
    expect: 1024,
    info: 'parseMemoryStat: reads the anon key (the OOM-relevant one)',
  },
  {
    fn: () => parseMemoryStat('anon 1024\nfile 4096\n', 'file'),
    expect: 4096,
    info: 'parseMemoryStat: reads any key',
  },
  {
    fn: () => parseMemoryStat('file 4096\n', 'anon'),
    expect: undefined,
    info: 'parseMemoryStat: missing key',
  },
  {
    fn: () => parseMemoryStat(undefined, 'anon'),
    expect: undefined,
    info: 'parseMemoryStat: missing file',
  },

  // ---- PSI ----
  {
    fn: () =>
      parsePsiLine('some avg10=12.50 avg60=5.00 avg300=1.00 total=1234\nfull avg10=1.00\n', 'some'),
    expect: { avg10: 12.5, avg60: 5, avg300: 1 },
    info: 'parsePsiLine: parses the "some" line',
  },
  {
    fn: () => parsePsiLine('some avg10=0.00\nfull avg10=99.00\n', 'full'),
    expect: { avg10: 99, avg60: 0, avg300: 0 },
    info: 'parsePsiLine: parses the "full" line and defaults missing fields to 0',
  },
  {
    fn: () => parsePsiLine('nonsense', 'some'),
    expect: undefined,
    info: 'parsePsiLine: missing level',
  },
  {
    fn: () => parsePsiLine(undefined, 'some'),
    expect: undefined,
    info: 'parsePsiLine: missing file (no PSI on this kernel)',
  },

  // ---- cpu.stat ----
  {
    fn: () =>
      parseCpuStat('nr_periods 100\nnr_throttled 7\nthrottled_usec 123456\n', 'throttled_usec'),
    expect: 123456,
    info: 'parseCpuStat: throttled_usec',
  },
  {
    fn: () => parseCpuStat('nr_throttled 7\n', 'nr_throttled'),
    expect: 7,
    info: 'parseCpuStat: nr_throttled',
  },
  {
    fn: () => parseCpuStat('nr_periods 100\n', 'nr_throttled'),
    expect: undefined,
    info: 'parseCpuStat: missing key',
  },
] satisfies Test[]

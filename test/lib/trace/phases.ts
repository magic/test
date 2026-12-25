import type { Test } from '#src/types.js'

import { isPhasesEnabled, markPhase, printPhases, resetPhases } from '#src/lib/trace/phases.js'

/** Run fn with MAGIC_TEST_PHASES set (restored after) and stderr captured. */
const withPhases = async <T>(enabled: boolean, fn: () => T): Promise<[T, string]> => {
  const prev = process.env.MAGIC_TEST_PHASES
  if (enabled) {
    process.env.MAGIC_TEST_PHASES = '1'
  } else {
    delete process.env.MAGIC_TEST_PHASES
  }
  const original = process.stderr.write.bind(process.stderr)
  let captured = ''
  process.stderr.write = (chunk: string): boolean => {
    captured += String(chunk)
    return true
  }
  try {
    const result = fn()
    return [result, captured]
  } finally {
    process.stderr.write = original
    if (prev === undefined) {
      delete process.env.MAGIC_TEST_PHASES
    } else {
      process.env.MAGIC_TEST_PHASES = prev
    }
  }
}

export default [
  {
    fn: () => withPhases(false, () => isPhasesEnabled()),
    expect: ([enabled]: [boolean, string]) => enabled === false,
    info: 'isPhasesEnabled is false without MAGIC_TEST_PHASES=1',
  },
  {
    fn: () => withPhases(true, () => isPhasesEnabled()),
    expect: ([enabled]: [boolean, string]) => enabled === true,
    info: 'isPhasesEnabled reflects MAGIC_TEST_PHASES=1',
  },
  {
    fn: () =>
      withPhases(true, () => {
        resetPhases()
        markPhase('alpha')
        markPhase('alpha') // first writer wins
        markPhase('beta')
        printPhases('test')
      }),
    expect: ([, output]: [void, string]) => {
      const lines = output.split('\n')
      return (
        lines[0] === '[test phases]' &&
        lines.some(l => l.includes('alpha')) &&
        lines.some(l => l.includes('beta')) &&
        // alpha appears exactly once (first-writer-wins)
        lines.filter(l => l.includes('alpha')).length === 1 &&
        lines.some(l => l.includes('ms') && l.includes('+'))
      )
    },
    info: 'printPhases renders the ordered phase table with deltas',
  },
  {
    fn: () =>
      withPhases(true, () => {
        resetPhases()
        printPhases('empty')
      }),
    expect: ([, output]: [void, string]) => output === '',
    info: 'printPhases with no marks writes nothing',
  },
  {
    fn: () =>
      withPhases(false, () => {
        resetPhases()
        markPhase('gamma')
        printPhases('disabled')
      }),
    expect: ([, output]: [void, string]) => output === '',
    info: 'printPhases is a no-op without the env var',
  },
] satisfies Test[]

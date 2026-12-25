import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import {
  degradedCompileInfo,
  degradedExportStub,
} from '#src/lib/svelte/compile/resolveSvelteOnlyExports/reexport.js'

/**
 * Degraded barrel-compile placeholders (OPEN_ISSUES §7 P1.1).
 *
 * A failed svelte-only barrel compile used to emit `export const X = {}`,
 * which turned the real cause into a baffling "X is not a function" at test
 * time — and a NON-timeout compile error was stubbed with no warning at all.
 * The replacement is callable and throws the cause WHEN USED; timeouts also
 * mark the transform degraded so the stub is never cached.
 */
export default [
  {
    fn: () =>
      degradedCompileInfo(
        '/proj/node_modules/pkg/Foo.svelte',
        new Error('compile timeout: Foo.svelte'),
      ),
    expect: has.properties({
      isTimeout: true,
      cause: has.string('Foo.svelte', 'did not compile within', 'placeholder'),
    }),
    info: 'compile-timeout errors classify as timeouts and name the file',
  },
  {
    fn: () =>
      degradedCompileInfo('/proj/src/Foo.svelte', new SyntaxError('boom: unexpected token }')),
    expect: has.properties({
      isTimeout: false,
      cause: has.string('Foo.svelte', 'failed to compile: boom: unexpected token }', 'placeholder'),
    }),
    info: 'non-timeout compile errors keep their message in the cause (and are now warned, never silent)',
  },
  {
    fn: () => degradedCompileInfo('/proj/src/Foo.svelte', 'a bare string throw'),
    expect: has.properties({
      isTimeout: false,
      cause: has.string('a bare string throw'),
    }),
    info: 'non-Error throws classify without crashing',
  },
  {
    fn: () => {
      const stub = degradedExportStub('Widget', 'the cause with "quotes" and\nnewline')
      // The stub must be an immediately-evaluable declarator whose value is
      // callable and throws the cause — extract the RHS and call it.
      const rhs = stub.replace(/^export const Widget = /, '')
      const factory = new Function(`return (${rhs})()`) as unknown as () => never
      try {
        factory()
        return { threw: false }
      } catch (e) {
        return { threw: true, message: e instanceof Error ? e.message : String(e) }
      }
    },
    expect: has.properties({
      threw: true,
      message: has.string('the cause with "quotes" and\nnewline'),
    }),
    info: 'the placeholder throws the exact cause (JSON-escaped, round-trips) when called — the failure points at the compile that failed',
  },
  {
    fn: () => degradedExportStub('Widget', 'cause'),
    expect: has.start('export const Widget = function Widget()'),
    info: 'stub shape: a named function declarator (is.fn-compatible, callable as a component)',
  },
] satisfies Test[]

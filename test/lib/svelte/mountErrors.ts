import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'

import fs from '@magic/fs'

import { mount } from '#src/svelte.js'

/**
 * The error-wrapping branches of mount(): the svelte.dev-link wrap, the
 * plain passthrough, and the props validation. The
 * "can only be used during component initialisation" (lifecycle) branch
 * needs svelteMount itself to throw synchronously with that message —
 * not reachable through a fixture without mocking the module-private
 * svelteMount, so it stays uncovered (noted in OPEN_ISSUES).
 */

const makeFixture = async (name: string, src: string): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-mounterr-'))
  const file = path.join(dir, name)
  await fs.writeFile(file, src)
  return file
}

const OK = '<script>\n  let { name = "world" } = $props()\n</script>\n<p>hello {name}</p>\n'

export default {
  // sequential: concurrent mounts race the shared svelte mutex/internals (the flake this suite hit)
  beforeEach: () => {},
  tests: [
    {
      fn: async () => {
        const file = await makeFixture(
          'Link.svelte',
          '<script>\n  throw new Error("see https://svelte.dev/docs/x for help")\n</script>\n<p>x</p>\n',
        )
        try {
          await mount(file)
          return 'no throw'
        } catch (e) {
          const message = (e as Error).message
          return [
            message.startsWith('[svelte]'),
            message.includes('https://svelte.dev/docs/x'),
            (e as Error).cause instanceof Error,
          ]
        }
      },
      expect: (v: unknown[]) => Array.isArray(v) && v[0] === true && v[1] === true && v[2] === true,
      info: 'a mount error mentioning svelte.dev is wrapped with the [svelte] prefix, the cause kept',
      __isolate: true,
    },
    {
      fn: async () => {
        const file = await makeFixture(
          'Plain.svelte',
          '<script>\n  throw new Error("plain boom")\n</script>\n<p>x</p>\n',
        )
        try {
          await mount(file)
          return 'no throw'
        } catch (e) {
          return (e as Error).message.includes('plain boom')
        }
      },
      expect: true,
      info: 'a plain mount error passes through with its message intact',
      __isolate: true,
    },
    {
      fn: async () => {
        const file = await makeFixture('Ok.svelte', OK)
        try {
          await mount(file, { props: { [Symbol('bad')]: 1 } as never })
          return 'no throw'
        } catch (e) {
          return (e as Error).message.includes('Prop keys must be strings')
        }
      },
      expect: true,
      info: 'symbol prop keys are rejected before mounting',
      __isolate: true,
    },
    {
      fn: async () => {
        const file = await makeFixture('Ok2.svelte', OK)
        const result = await mount(file)
        // the failed mounts above must not leak into the next mount
        return [result.target.innerHTML.includes('hello'), typeof result.unmount === 'function']
      },
      expect: (v: unknown[]) => v[0] === true && v[1] === true,
      info: 'a failed mount leaves the next mount healthy (mutex released, state clean)',
      __isolate: true,
    },
  ] satisfies Test[],
} satisfies { beforeEach: () => void; tests: Test[] }

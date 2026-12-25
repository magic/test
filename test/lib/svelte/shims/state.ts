import type { Test } from '#src/types.js'

import {
  createContext,
  getDefaultContext,
  getContext,
  navigating,
  page,
  reset,
  resetDefaultContext,
  runWithContext,
  updated,
} from '#src/lib/svelte/shims/$app/state.js'

const customPage = () => ({
  url: new URL('http://example.com/deep?x=1'),
  params: { id: '42' },
  routeId: '/deep/[id]',
  data: { hello: 'world' },
  status: 404,
  error: null,
})

export default [
  // default context (no mount running)
  {
    fn: () => [page.url.href, page.status, page.routeId],
    expect: (v: unknown[]) => v[0] === 'http://localhost/' && v[1] === 200 && v[2] === '',
    info: 'the page proxy answers from the default context',
  },
  {
    fn: () => ['url' in page, 'nope' in page],
    expect: (v: unknown[]) => v[0] === true && v[1] === false,
    info: 'the page proxy has-trap reflects the context page',
  },
  {
    fn: () => Object.keys(page).sort(),
    expect: (v: unknown[]) =>
      JSON.stringify(v) ===
      JSON.stringify(['data', 'error', 'form', 'params', 'routeId', 'status', 'url']),
    info: 'the page proxy ownKeys trap lists the context page keys',
  },
  {
    fn: () => {
      const desc = Object.getOwnPropertyDescriptor(page, 'url')
      const missing = Object.getOwnPropertyDescriptor(page, 'nope')
      return [desc?.value instanceof URL, missing]
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === undefined,
    info: 'the page proxy descriptor trap exposes values, undefined for missing keys',
  },
  {
    fn: () => [navigating?.from, 'from' in (navigating ?? {})],
    expect: (v: unknown[]) => v[0] === undefined && v[1] === false,
    info: 'the navigating proxy is empty while no navigation runs',
  },

  // custom context via runWithContext
  {
    fn: () => {
      const ctx = createContext()
      ctx.page.set(customPage())
      return runWithContext(ctx, async () => [
        page.url.href,
        page.status,
        page.params.id,
        (page.data as { hello: string }).hello,
      ])
    },
    expect: (v: unknown[]) =>
      v[0] === 'http://example.com/deep?x=1' && v[1] === 404 && v[2] === '42' && v[3] === 'world',
    info: 'inside runWithContext the page proxy reads the context page',
  },
  {
    fn: () => {
      const ctx = createContext()
      const nav = {
        from: new URL('http://localhost/'),
        to: new URL('http://localhost/next'),
        type: 'push',
        willUnload: false,
        delta: 0,
        complete: () => {},
      }
      ctx.navigating.set(nav)
      return runWithContext(ctx, async () => [
        navigating?.to.href,
        'to' in (navigating ?? {}),
        Object.keys(navigating ?? {}).length > 0,
        Object.getOwnPropertyDescriptor(navigating, 'type')?.value,
        Object.getOwnPropertyDescriptor(navigating, 'nope'),
      ])
    },
    expect: (v: unknown[]) =>
      v[0] === 'http://localhost/next' &&
      v[1] === true &&
      v[2] === true &&
      v[3] === 'push' &&
      v[4] === undefined,
    info: 'the navigating proxy reads the context navigation (all four traps)',
  },
  {
    fn: () => {
      const ctx = createContext()
      return runWithContext(ctx, async () => getContext() === ctx)
    },
    expect: true,
    info: 'getContext returns the running context',
  },
  {
    fn: () => getContext(),
    expect: undefined,
    info: 'getContext is undefined outside any context',
  },

  // updated + reset
  {
    fn: async () => [updated.current, await updated.check()],
    expect: (v: unknown[]) => v[0] === false && v[1] === false,
    info: 'updated never reports a pending update in the shim',
  },
  {
    fn: () => {
      getDefaultContext().page.set(customPage())
      const dirty = page.status
      resetDefaultContext()
      const clean = page.status
      return [dirty, clean]
    },
    expect: (v: unknown[]) => v[0] === 404 && v[1] === 200,
    info: 'resetDefaultContext restores the default page',
  },
  {
    fn: () => {
      getDefaultContext().page.set(customPage())
      reset()
      return page.status
    },
    expect: 200,
    info: 'reset() is the public reset entry point',
  },
] satisfies Test[]

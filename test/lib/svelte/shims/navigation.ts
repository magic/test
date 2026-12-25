import type { Test } from '#src/types.js'

import { get } from 'svelte/store'
import {
  afterNavigate,
  beforeNavigate,
  disableScrollHandling,
  goto,
  invalidate,
  invalidateAll,
  onNavigate,
  preloadCode,
  preloadData,
  pushState,
  replaceState,
  reset,
} from '#src/lib/svelte/shims/$app/navigation.js'
import {
  createContext,
  getDefaultContext,
  runWithContext,
} from '#src/lib/svelte/shims/$app/state.js'

export default [
  {
    fn: async () => {
      const ctx = createContext()
      await runWithContext(ctx, async () => {
        await goto('/new?x=1')
      })
      return get(ctx.page).url.href
    },
    expect: 'http://localhost/new?x=1',
    info: 'goto updates the page url',
  },
  {
    fn: async () => {
      const ctx = createContext()
      const seen: Array<{ from: string; to: string; type: string }> = []
      let cleaned = 0
      ctx.callbacks.before.push(nav =>
        seen.push({ from: nav.from.href, to: nav.to.href, type: nav.type }),
      )
      ctx.callbacks.after.push(nav =>
        seen.push({ from: nav.from.href, to: nav.to.href, type: nav.type }),
      )
      ctx.callbacks.on.push(() => {
        cleaned++
        return () => {
          cleaned += 10
        }
      })
      await runWithContext(ctx, async () => {
        await goto('/target')
      })
      return [seen.length, seen[0]?.type, seen[1]?.to, cleaned, get(ctx.navigating)]
    },
    expect: (v: unknown[]) =>
      v[0] === 2 &&
      v[1] === 'goto' &&
      v[2] === 'http://localhost/target' &&
      v[3] === 11 &&
      v[4] === null,
    info: 'goto fires before/after callbacks in order, runs the on-callback + its cleanup, clears navigating',
  },
  {
    fn: async () => {
      const ctx = createContext()
      ctx.callbacks.before.push(() => {
        throw new Error('bad before')
      })
      ctx.callbacks.after.push(() => {
        throw new Error('bad after')
      })
      ctx.callbacks.on.push(() => {
        throw new Error('bad on')
      })
      const result = await runWithContext(ctx, async () => {
        await goto('/survives')
        return get(ctx.page).url.href
      })
      return result
    },
    expect: 'http://localhost/survives',
    info: 'a throwing navigation callback never breaks goto',
  },
  {
    fn: async () => {
      const ctx = createContext()
      let pageAfter: unknown
      await runWithContext(ctx, async () => {
        await goto(new URL('http://localhost/abs'))
        const afterUrl = get(ctx.page).url.href
        await goto('/rel', { state: { foo: 'bar' } })
        pageAfter = get(ctx.page)
        return [afterUrl, pageAfter]
      })
      return [
        (pageAfter as { url: URL; foo?: string }).url.href,
        (pageAfter as { foo?: string }).foo,
      ]
    },
    expect: (v: unknown[]) => v[0] === 'http://localhost/rel' && v[1] === 'bar',
    info: 'goto accepts a URL object and merges the state option into the page',
  },
  {
    fn: () => {
      const ctx = createContext()
      runWithContext(ctx, async () => {
        pushState('/pushed', { a: 1 })
        replaceState('/replaced', { b: 2 })
      })
      const page = get(ctx.page)
      return [
        page.url.href,
        (page as unknown as { a?: number }).a,
        (page as unknown as { b?: number }).b,
      ]
    },
    expect: (v: unknown[]) => v[0] === 'http://localhost/replaced' && v[1] === 1 && v[2] === 2,
    info: 'pushState/replaceState update the page url and merge state',
  },
  {
    fn: async () => {
      const [inv, invAll, data, code] = await Promise.all([
        invalidate('/x'),
        invalidateAll(),
        preloadData('/y'),
        preloadCode('/z'),
      ])
      return [inv, invAll, data, code]
    },
    expect: (v: unknown[]) =>
      v[0] === undefined &&
      v[1] === undefined &&
      JSON.stringify(v[2]) === JSON.stringify({ type: 'loaded', status: 200, data: {} }) &&
      v[3] === undefined,
    info: 'invalidate/invalidateAll/preloadCode resolve; preloadData reports a loaded 200',
  },
  {
    fn: async () => {
      const ctx = createContext()
      const seen: string[] = []
      await runWithContext(ctx, async () => {
        const unBefore = beforeNavigate(nav => seen.push('before:' + nav.to.pathname))
        const unAfter = afterNavigate(nav => seen.push('after:' + nav.to.pathname))
        onNavigate(nav => {
          seen.push('on:' + nav.to.pathname)
          return () => seen.push('cleanup')
        })
        await goto('/hooked')
        unBefore()
        unAfter()
        await goto('/unhooked')
      })
      return seen
    },
    expect: (v: unknown[]) =>
      JSON.stringify(v) ===
      JSON.stringify([
        'before:/hooked',
        'after:/hooked',
        'on:/hooked',
        'cleanup',
        'on:/unhooked',
        'cleanup',
      ]),
    info: 'beforeNavigate/afterNavigate unsubscribe; onNavigate stays subscribed until the context ends',
  },
  {
    fn: () => {
      // no context running — beforeNavigate registers on the DEFAULT context
      beforeNavigate(() => {})
      const beforeReset = getDefaultContext().callbacks.before.length
      reset()
      const afterReset = getDefaultContext().callbacks.before.length
      return [beforeReset > 0, afterReset]
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === 0,
    info: 'reset() clears the default context callbacks',
  },
  {
    fn: () => {
      disableScrollHandling()
      return true
    },
    expect: true,
    info: 'disableScrollHandling is a no-op',
  },
] satisfies Test[]

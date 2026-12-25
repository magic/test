import type { Test } from '#src/types.js'

import { asset, match, resolve } from '#src/lib/svelte/shims/$app/paths.js'

// This repo has no vite.config, so the shim imported with base='' and
// assets='' — the assertions below are base-relative.

export default [
  {
    fn: () => resolve('/about'),
    expect: '/about',
    info: 'resolve(pathname) prepends the (empty) base',
  },
  {
    fn: () => [resolve('http://example.com/x'), resolve('https://example.com/y')],
    expect: (v: unknown[]) => v[0] === 'http://example.com/x' && v[1] === 'https://example.com/y',
    info: 'absolute URLs pass through resolve untouched',
  },
  {
    fn: () => resolve('/blog/:slug', { slug: 'hello world' }),
    expect: '/blog/hello%20world',
    info: 'colon params are substituted and URL-encoded',
  },
  {
    fn: () => resolve('/users/[id]/posts/[postId]', { id: '7', postId: '9' }),
    expect: '/users/7/posts/9',
    info: 'bracket params (SvelteKit syntax) are substituted',
  },
  {
    fn: () => [resolve('/x', null as never), resolve('/x', 'nope' as never)],
    expect: (v: unknown[]) => v[0] === '/x' && v[1] === '/x',
    info: 'missing/invalid params fall back to the bare route id',
  },
  {
    fn: () => resolve('/blog/:missing', {}),
    expect: '/blog/',
    info: 'a param with no value substitutes the empty string',
  },

  // match() — the documented three-pattern shim
  {
    fn: () => match('/blog/hello'),
    expect: { id: '/blog/[slug]', params: { slug: 'hello' } },
    info: 'match extracts the slug param',
  },
  {
    fn: () => match('/users/42'),
    expect: { id: '/users/[userId]', params: { userId: '42' } },
    info: 'match extracts the user id',
  },
  {
    fn: () => match('/de/some/deep/path'),
    expect: (v: { id: string; params: Record<string, string> } | null) =>
      v !== null &&
      v.id === '/[lang]/[...rest]' &&
      v.params.lang === 'de' &&
      v.params['...rest'] === 'some/deep/path',
    info: 'the catch-all pattern matches multi-segment paths',
  },
  {
    fn: () => match('/blog/deep%20case'),
    expect: (v: { params: Record<string, string> } | null) => v?.params.slug === 'deep case',
    info: 'match URL-decodes param values',
  },
  {
    fn: () => match(new URL('http://localhost/blog/x')),
    expect: null,
    info: 'a URL object (absolute href) matches nothing — documented shim limitation',
  },
  {
    fn: () => match('/zzz'),
    expect: null,
    info: 'a single-segment path that matches no pattern returns null',
  },

  // asset()
  {
    fn: () => asset('/logo.png'),
    expect: '/logo.png',
    info: 'asset prefixes with assets/base (both empty here)',
  },
] satisfies Test[]

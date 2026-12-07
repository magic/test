export const View = () => [
  h1({ id: 'svelte-4-vs-5' }, 'Svelte 4 vs 5'),

  p([
    'Testing Svelte components with @magic/test has different',
    ' capabilities depending on the Svelte version.',
    'These limitations are inherited from svelte.',
  ]),

  p(
    'The svelte 4 functionality is not tested, we moved all our libraries to svelte 5, there be dragons.',
  ),

  p([
    'the built-in mount() uses the Svelte 5 client API (svelte.mount from svelte/src/index-client.js),',
    ' so svelte 4 components cannot be mounted with it — see “Svelte 5 only” below.',
  ]),

  h2({}, 'Feature Comparison'),

  table([
    tr([th('Feature'), th('Svelte 4'), th('Svelte 5')]),
    tr([
      td('Component mounting (mount())'),
      td({ class: 'align-center' }, '❌'),
      td({ class: 'align-center' }, '✅'),
    ]),
    tr([
      td('Component interaction helpers'),
      td({ class: 'align-center' }, '❌'),
      td({ class: 'align-center' }, '✅'),
    ]),
    tr([td('Auto-export ($state/$derived)'), td('❌'), td({ class: 'align-center' }, '✅')]),
    tr([td('Runes'), td('❌'), td({ class: 'align-center' }, '✅')]),
    tr([
      td('compileSvelte'),
      td({ class: 'align-center' }, '✅'),
      td({ class: 'align-center' }, '✅'),
    ]),
    tr([
      td('createStaticPage'),
      td({ class: 'align-center' }, '✅'),
      td({ class: 'align-center' }, '✅'),
    ]),
    tr([
      td('SvelteKit mocks'),
      td({ class: 'align-center' }, '✅'),
      td({ class: 'align-center' }, '✅'),
    ]),
  ]),

  h2({}, 'What Works in Both'),

  ul([
    li('compileSvelte for source compilation'),
    li('createStaticPage for SvelteKit testing'),
    li('SvelteKit $app/* mocks'),
    li('html() and text() assertions on any mounted element'),
  ]),

  h2({}, 'Svelte 5 Only'),

  ul([
    li('Component mounting with mount()'),
    li('Interaction helpers (click, input, keyDown, ...)'),
    li('Auto-export of $state and $derived runes'),
    li('Rune-based reactivity'),
  ]),

  p([
    'Svelte 5 automatically exports $state and $derived variables,',
    ' making them accessible in tests without manual exports.',
  ]),

  h2({}, 'Svelte 4 Components'),

  p([
    'The built-in mount() requires the Svelte 5 client API, and svelte 4 has no runes,',
    ' so svelte 4 components need a manual setup and manual prop exports:',
  ]),

  h3({}, 'Svelte 4: mounting is manual'),

  Pre(`
<!-- Component.svelte (Svelte 4) -->
<script>
  export let count = 0
</script>

<button on:click={() => count++}>
  {count}
</button>
`),

  p([
    'mount the compiled component with svelte 4’s own component API in your own test code:',
    ' compileSvelte() for the compilation, initDOM()/getDocument() for the DOM,',
    ' then new Component({ target, props }) — exported props are available on the instance.',
    ' This path is not tested by us; the built-in mount() and interaction helpers',
    ' are Svelte 5 only.',
  ]),

  h3({}, 'Svelte 5 Auto-Export'),

  Pre(`
<!-- Component.svelte (Svelte 5) -->
<script>
  let count = $state(0)
</script>

<button class="inc">+</button>
<span>{count}</span>
`),

  Pre(`
import { mount } from '@magic/test/svelte'

export default [
  {
    component: './Component.svelte',
    fn: async ({ component }) => component.count,  // works automatically!
    expect: 0,
    info: 'access $state without manual export',
  },
]
`),

  h2({}, 'See Also'),
  Link({ to: '/svelte/' }, 'Svelte Testing Guide'),
]

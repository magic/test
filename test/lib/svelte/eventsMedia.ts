import type { Element } from 'happy-dom'
import type { Test } from '#src/types.js'

import { getDocument, initDOM } from '#lib/dom/index.js'
import {
  animationStart,
  animationEnd,
  animationIteration,
  transitionEnd,
  play,
  pause,
} from '#lib/svelte/events.js'

initDOM()
const doc = getDocument()

// Records the event type(s) an element receives, so a dispatch that silently
// never fires is a failure rather than a no-op that "passes".
const record = (el: Element, types: string[]): string[] => {
  const seen: string[] = []
  for (const t of types) {
    el.addEventListener(t, () => seen.push(t))
  }
  return seen
}

export default [
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['animationstart'])
      animationStart(el)
      return seen
    },
    expect: ['animationstart'],
    info: 'animationStart dispatches animationstart',
  },
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['animationend'])
      animationEnd(el)
      return seen
    },
    expect: ['animationend'],
    info: 'animationEnd dispatches animationend',
  },
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['animationiteration'])
      animationIteration(el)
      return seen
    },
    expect: ['animationiteration'],
    info: 'animationIteration dispatches animationiteration',
  },
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['transitionend'])
      transitionEnd(el)
      return seen
    },
    expect: ['transitionend'],
    info: 'transitionEnd dispatches transitionend',
  },
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['play'])
      play(el)
      return seen
    },
    expect: ['play'],
    info: 'play dispatches play',
  },
  {
    fn: () => {
      const el = doc.createElement('div')
      doc.body.appendChild(el)
      const seen = record(el, ['pause'])
      pause(el)
      return seen
    },
    expect: ['pause'],
    info: 'pause dispatches pause',
  },
  // selector form: the event lands on the matched descendant, not the root
  {
    fn: () => {
      const root = doc.createElement('div')
      const inner = doc.createElement('span')
      root.appendChild(inner)
      doc.body.appendChild(root)
      const seenInner = record(inner, ['animationstart'])
      const seenRoot = record(root, ['animationstart'])
      animationStart(root, 'span')
      return { inner: seenInner, root: seenRoot }
    },
    // dispatched on the matched descendant, then bubbles up through the root
    expect: (v: { inner: string[]; root: string[] }) => v.inner.length === 1 && v.root.length === 1,
    info: 'animationStart with a selector dispatches on the matched descendant',
  },
  // a selector that matches nothing dispatches nothing (and must not throw)
  {
    fn: () => {
      const root = doc.createElement('div')
      doc.body.appendChild(root)
      const seen = record(root, ['transitionend'])
      transitionEnd(root, '.nope')
      return seen
    },
    expect: (v: unknown[]) => v.length === 0,
    info: 'transitionEnd with an unmatched selector is a no-op',
  },
  // events bubble: a listener on an ancestor still sees them
  {
    fn: () => {
      const root = doc.createElement('div')
      const inner = doc.createElement('span')
      root.appendChild(inner)
      doc.body.appendChild(root)
      const seen = record(root, ['transitionend'])
      transitionEnd(inner)
      return seen
    },
    expect: ['transitionend'],
    info: 'transitionEnd bubbles to ancestors',
  },
  // media helpers work on a real media element
  {
    fn: () => {
      const video = doc.createElement('video')
      doc.body.appendChild(video)
      const seen = record(video, ['play', 'pause'])
      play(video)
      pause(video)
      return seen
    },
    expect: ['play', 'pause'],
    info: 'play and pause dispatch on a media element',
  },
] satisfies Test[]

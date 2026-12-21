import type { Test } from '#src/types.js'

import is from '@magic/types'

import { createCanvasPolyfill } from '#lib/dom/canvas.js'
import { has } from '#lib/has.js'

export default [
  // createCanvasPolyfill - called twice should not throw
  {
    fn: () => {
      createCanvasPolyfill()
      createCanvasPolyfill()
      return true
    },
    expect: true,
    info: 'calling createCanvasPolyfill twice is safe',
  },
  // Canvas element gets 2d context
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      canvas.width = 200
      canvas.height = 100
      const ctx = canvas.getContext('2d')
      return !!ctx
    },
    expect: true,
    info: 'canvas.getContext("2d") returns a context',
  },
  // Non-2d context returns original/undefined
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      // webgl might not exist in happy-dom, but we can try
      const ctx = canvas.getContext('webgl')
      return ctx
    },
    expect: (v: unknown) => v !== undefined,
    info: 'canvas.getContext("webgl") returns something (may be null)',
  },
  // toDataURL exists on context
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      return (ctx as unknown as Record<string, unknown>)?.toDataURL
    },
    expect: is.function,
    info: 'context has toDataURL method',
  },
  // drawImage exists on context
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      return (ctx as unknown as Record<string, unknown>)?.drawImage
    },
    expect: is.function,
    info: 'context has drawImage method',
  },
  // fillRect works
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      ctx?.fillRect(0, 0, 10, 10)
      return true
    },
    expect: true,
    info: 'fillRect does not throw',
  },
  // canvas dimensions are respected
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      canvas.width = 300
      canvas.height = 150
      const ctx = canvas.getContext('2d') as { canvas: { width: number; height: number } } | null
      return { width: ctx?.canvas.width, height: ctx?.canvas.height }
    },
    expect: has.properties({ width: 300, height: 150 }),
    info: 'canvas dimensions are preserved in context',
  },
  // toDataURL with custom mime type
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null
      const toDataURL = (
        ctx as unknown as Record<string, (mime?: string, quality?: number) => string | undefined>
      )?.toDataURL
      const result = toDataURL?.call(ctx, 'image/jpeg', 0.8)
      return result
    },
    expect: is.string,
    info: 'toDataURL returns string (may be empty if no impl)',
  },
  // Multiple canvases get independent contexts
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas1 = document.createElement('canvas')
      const canvas2 = document.createElement('canvas')
      canvas1.width = 100
      canvas2.width = 200
      const ctx1 = canvas1.getContext('2d')
      const ctx2 = canvas2.getContext('2d')
      // Different canvas elements should have different context instances
      return { ctx1, ctx2 }
    },
    expect: (v: { ctx1: unknown; ctx2: unknown }) =>
      v.ctx1 !== null && v.ctx2 !== null && v.ctx1 !== v.ctx2,
    info: 'different canvases get different contexts',
  },
  // element-level toDataURL rasterizes via the node canvas (happy-dom's does not)
  {
    fn: () => {
      createCanvasPolyfill()
      const canvas = document.createElement('canvas')
      canvas.width = 10
      canvas.height = 10
      const ctx = canvas.getContext('2d') as { fillRect?: (...args: unknown[]) => void } | null
      ctx?.fillRect?.(0, 0, 10, 10)
      return (canvas as unknown as { toDataURL: (mime?: string) => string }).toDataURL('image/png')
    },
    expect: (v: string) => v.startsWith('data:image/png') && v.length > 50,
    info: 'element toDataURL returns a real rasterized data url',
  },
  // element-level toBlob delivers a non-empty blob (happy-dom's is empty)
  {
    fn: () =>
      new Promise(resolve => {
        createCanvasPolyfill()
        const canvas = document.createElement('canvas')
        canvas.width = 10
        canvas.height = 10
        const ctx = canvas.getContext('2d')
        ctx?.fillRect(0, 0, 10, 10)
        ;(
          canvas as unknown as {
            toBlob: (
              cb: (blob: { size: number; type: string } | null) => void,
              mime?: string,
            ) => void
          }
        ).toBlob(blob => resolve({ size: blob?.size ?? -1, type: blob?.type ?? '' }), 'image/png')
      }),
    expect: (v: { size: number; type: string }) => v.size > 0 && v.type === 'image/png',
    info: 'element toBlob delivers a non-empty blob (happy-dom returns an empty one)',
  },
  // toBlob without a prior getContext still rasterizes
  {
    fn: () =>
      new Promise(resolve => {
        createCanvasPolyfill()
        const canvas = document.createElement('canvas')
        canvas.width = 5
        canvas.height = 5
        ;(
          canvas as unknown as {
            toBlob: (cb: (blob: { size: number } | null) => void, mime?: string) => void
          }
        ).toBlob(blob => resolve(blob?.size ?? -1), 'image/jpeg')
      }),
    expect: (v: number) => v > 0,
    info: 'toBlob works on a canvas that never had a 2d context',
  },
] satisfies Test[]

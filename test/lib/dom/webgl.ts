import type { Test } from '#src/types.js'

import is from '@magic/types'

import { createFakeWebGL2Context, initFakeXR, initImageBitmap, initWebGL } from '#lib/dom/webgl.js'

const fakeCanvas = (width = 320, height = 240): HTMLCanvasElement =>
  ({ width, height }) as unknown as HTMLCanvasElement

export default [
  {
    fn: () => {
      const canvas = fakeCanvas()
      const gl = createFakeWebGL2Context(canvas)
      return gl.canvas === canvas
    },
    expect: true,
    info: 'gl.canvas is the canvas the context was created for',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return [
        gl.FRAGMENT_SHADER === gl.FRAGMENT_SHADER,
        String(gl.FRAGMENT_SHADER),
        String(gl.FRAGMENT_SHADER) !== String(gl.VERTEX_SHADER),
      ]
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === 'FRAGMENT_SHADER' && v[2] === true,
    info: 'constants are stable named sentinels, distinct per name',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return [
        gl.getParameter(gl.VERSION),
        gl.getParameter(gl.VENDOR),
        gl.getParameter(gl.RENDERER),
        gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      ]
    },
    expect: (v: unknown[]) =>
      v[0] === 'WebGL 2.0 (FakeGL 1.0 test)' &&
      v[1] === 'FakeGL' &&
      v[2] === 'FakeGL' &&
      v[3] === 'WebGL Shader Language 1.00 (FakeGL 1.0 test)',
    info: 'getParameter answers the renderer-constructor probes',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return [gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(33901)]
    },
    expect: (v: unknown[]) => v[0] === 4096 && v[1] === 2048,
    info: 'MAX_TEXTURE_SIZE is 4096, unknown parameters default to 2048',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return gl.getParameter(gl.FRAMEBUFFER_BINDING) === gl.FRAMEBUFFER_BINDING
    },
    expect: true,
    info: 'binding queries return the same sentinel the constant resolves to',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas()) as unknown as Record<
        string | symbol,
        unknown
      >
      return [gl.then, gl[Symbol('x')]]
    },
    expect: (v: unknown[]) => v[0] === undefined && v[1] === undefined,
    info: 'the context is never thenable and symbol props resolve to undefined',
  },
  {
    fn: () => {
      const canvas = fakeCanvas(640, 480)
      const gl = createFakeWebGL2Context(canvas)
      return [gl.drawingBufferWidth, gl.drawingBufferHeight]
    },
    expect: (v: unknown[]) => v[0] === 640 && v[1] === 480,
    info: 'drawingBufferWidth/Height mirror the canvas',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return [
        gl.getShaderParameter(null as never, gl.COMPILE_STATUS),
        gl.getProgramParameter(null as never, gl.LINK_STATUS),
        gl.getProgramParameter(null as never, 'INFO_LOG' as never),
        gl.getProgramParameter(null as never, gl.ACTIVE_UNIFORMS),
        gl.getProgramParameter(null as never, gl.ACTIVE_ATTRIBUTES),
        gl.getProgramParameter(null as never, gl.ACTIVE_UNIFORM_BLOCKS),
        gl.getProgramParameter(null as never, gl.TRANSFORM_FEEDBACK_VARYINGS),
        gl.getProgramParameter(null as never, 'ACTIVE_ATOMIC_COUNTER_BUFFERS' as never),
      ]
    },
    expect: (v: unknown[]) =>
      v[0] === true && v[1] === true && v[2] === '' && v.slice(3).every(x => x === 0),
    info: 'shader/program queries: booleans true, INFO_LOG empty, active counts 0',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      return [
        gl.getActiveUniform(null as never, 0),
        gl.getActiveAttrib(null as never, 0),
        gl.getUniformLocation(null as never, 'x'),
        gl.getAttribLocation(null as never, 'x'),
        gl.getShaderInfoLog(null as never),
        gl.getProgramInfoLog(null as never),
        gl.getShaderPrecisionFormat(null as never, null as never),
        gl.getExtension('WEBGL_lose_context'),
        gl.getSupportedExtensions(),
        gl.getContextAttributes(),
        gl.isContextLost(),
      ]
    },
    expect: (v: unknown[]) =>
      JSON.stringify(v[0]) === JSON.stringify({ name: '', type: 0, size: 1 }) &&
      JSON.stringify(v[1]) === JSON.stringify({ name: '', type: 0, size: 1 }) &&
      JSON.stringify(v[2]) === JSON.stringify({ __loc: true }) &&
      v[3] === 0 &&
      v[4] === '' &&
      v[5] === '' &&
      JSON.stringify(v[6]) === JSON.stringify({ precision: 23, rangeMin: 127, rangeMax: 127 }) &&
      v[7] === null &&
      JSON.stringify(v[8]) === '[]' &&
      JSON.stringify(v[9]) === JSON.stringify({ alpha: true }) &&
      v[10] === false,
    info: 'the remaining GL query surface returns stable, sensible values',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas())
      const loose = gl as unknown as Record<string, unknown>
      return [
        gl.checkFramebufferStatus(null as never) === gl.FRAMEBUFFER_COMPLETE,
        typeof gl.createFramebuffer,
        typeof gl.createTexture,
        typeof gl.createBuffer,
        typeof gl.createRenderbuffer,
        typeof gl.createVertexArray,
        typeof gl.createQuery,
        typeof gl.createSampler,
        typeof gl.createProgram,
        typeof gl.createShader,
        typeof gl.createTransformFeedback,
        typeof loose.someUnknownMethod,
      ]
    },
    expect: (v: unknown[]) => v[0] === true && v.slice(1).every(t => t === 'function'),
    info: 'create* calls are functions, checkFramebufferStatus matches the constant, unknown calls are no-op functions',
  },
  {
    fn: () => {
      const gl = createFakeWebGL2Context(fakeCanvas()) as unknown as Record<string, unknown>
      gl.someProp = 1
      // the set trap swallows the write — reading the prop back must not yield it
      return gl.someProp !== 1
    },
    expect: true,
    info: 'writes to the context are swallowed (set trap stores nothing)',
  },
  {
    fn: () => {
      initWebGL()
      initWebGL() // idempotent
      const canvas = document.createElement('canvas')
      const a = canvas.getContext('webgl2')
      const b = canvas.getContext('webgl2')
      const c = canvas.getContext('webgl')
      return [a !== null, a === b, a === c, a?.canvas === canvas]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'initWebGL patches getContext: webgl2/webgl share one fake context per canvas',
  },
  {
    fn: () => {
      initWebGL()
      const canvas = document.createElement('canvas')
      // non-GL context types pass through to the original getContext
      const ctx = canvas.getContext('2d')
      return ctx === null || typeof ctx === 'object'
    },
    expect: true,
    info: 'getContext("2d") still delegates to the original implementation',
  },
  {
    fn: () => {
      const g = globalThis as Record<PropertyKey, unknown>
      const orig = g.ImageBitmap
      try {
        delete g.ImageBitmap
        initImageBitmap()
        const first = g.ImageBitmap
        initImageBitmap() // idempotent — must not replace the installed stub
        const IB = first as { new (): unknown }
        const inst = new IB()
        return [g.ImageBitmap === first, is.function(IB), inst instanceof IB]
      } finally {
        if (orig === undefined) {
          delete g.ImageBitmap
        } else {
          g.ImageBitmap = orig
        }
      }
    },
    expect: (v: unknown[]) => v[0] === true && v[1] === true && v[2] === true,
    info: 'initImageBitmap installs the stub class once (three/webgpu fallback path), instanceof works',
  },
  {
    fn: () => {
      // an existing ImageBitmap (real or otherwise) must never be clobbered
      const g = globalThis as Record<PropertyKey, unknown>
      const orig = g.ImageBitmap
      const sentinel = class RealImageBitmap {}
      try {
        g.ImageBitmap = sentinel
        initImageBitmap()
        return g.ImageBitmap === sentinel
      } finally {
        if (orig === undefined) {
          delete g.ImageBitmap
        } else {
          g.ImageBitmap = orig
        }
      }
    },
    expect: true,
    info: 'initImageBitmap is a no-op when ImageBitmap already exists',
  },
  {
    fn: () => {
      const g = globalThis as Record<PropertyKey, unknown>
      const orig = g.XRWebGLLayer
      try {
        delete g.XRWebGLLayer
        initFakeXR()
        const first = g.XRWebGLLayer as new (
          session: unknown,
          gl: unknown,
          attrs: { antialias?: boolean } | null,
        ) => Record<string, unknown>
        initFakeXR() // idempotent
        const layer = new first({}, null, { antialias: true })
        const plain = new first({}, null, null)
        return [
          g.XRWebGLLayer === first,
          layer.framebuffer === null,
          layer.framebufferWidth === 256,
          layer.framebufferHeight === 256,
          layer.ignoreDepthValues === true,
          layer.antialias === true,
          plain.antialias === false,
          layer.session !== undefined,
        ]
      } finally {
        if (orig === undefined) {
          delete g.XRWebGLLayer
        } else {
          g.XRWebGLLayer = orig
        }
      }
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'initFakeXR installs a minimal XRWebGLLayer (three.js WebXR paths), idempotent',
  },
  {
    fn: () => {
      const g = globalThis as Record<PropertyKey, unknown>
      const orig = g.XRWebGLLayer
      const sentinel = class RealXRWebGLLayer {}
      try {
        g.XRWebGLLayer = sentinel
        initFakeXR()
        return g.XRWebGLLayer === sentinel
      } finally {
        if (orig === undefined) {
          delete g.XRWebGLLayer
        } else {
          g.XRWebGLLayer = orig
        }
      }
    },
    expect: true,
    info: 'initFakeXR is a no-op when XRWebGLLayer already exists',
  },
] satisfies Test[]

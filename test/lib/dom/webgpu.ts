import type { TestCase } from '#src/types.js'

import is from '@magic/types'

import { initWebGL } from '#lib/dom/webgl.js'
import {
  createFakeGPUQueue,
  createFakeGPUCanvasContext,
  createFakeWebGPU,
  createFakeWebGPUAdapter,
  createFakeWebGPUDevice,
  FAKE_WEBGPU_FEATURES,
  FAKE_WEBGPU_LIMITS,
  getSharedFakeWebGPU,
  initWebGPU,
} from '#lib/dom/webgpu.js'

type Fn = (...args: unknown[]) => unknown

interface FakePass {
  setPipeline: Fn
  setBindGroup: Fn
  setVertexBuffer: Fn
  draw: Fn
  dispatchWorkgroups: Fn
  setViewport: Fn
  setScissorRect: Fn
  end: Fn
}

interface FakeEncoder {
  beginRenderPass: (d?: Record<string, unknown>) => FakePass
  beginComputePass: (d?: Record<string, unknown>) => FakePass
  beginRenderBundleEncoder: (d?: Record<string, unknown>) => { finish: () => unknown }
  finish: (d?: Record<string, unknown>) => unknown
}

interface FakeDevice {
  features: Set<string>
  limits: Record<string, number>
  queue: { writeBuffer: Fn; submit: Fn; onuncapturederror: unknown }
  lost: Promise<{ reason: string; message: string }>
  destroyed: Promise<void>
  pushErrorScope: Fn
  popErrorScope: () => Promise<unknown>
  destroy: Fn
  createBuffer: (d?: Record<string, unknown>) => Record<string, unknown>
  createTexture: (d?: Record<string, unknown>) => Record<string, unknown>
  createShaderModule: (d?: Record<string, unknown>) => Record<string, unknown>
  createPipelineLayout: (d?: Record<string, unknown>) => Record<string, unknown>
  createRenderPipeline: (d?: Record<string, unknown>) => Record<string, unknown>
  createRenderPipelineAsync: (d?: Record<string, unknown>) => Promise<Record<string, unknown>>
  createComputePipelineAsync: (d?: Record<string, unknown>) => Promise<Record<string, unknown>>
  createCommandEncoder: (d?: Record<string, unknown>) => FakeEncoder
  createQuerySet: (d?: Record<string, unknown>) => Record<string, unknown>
}

interface FakeGPU {
  requestAdapter: (options?: Record<string, unknown>) => Promise<Record<string, unknown>>
  requestAdapterInfo: () => Promise<{ vendor: string }>
  getPreferredCanvasFormat: () => string
}

const gpu = () => navigator.gpu as unknown as FakeGPU
const device = () => getSharedFakeWebGPU().device as unknown as FakeDevice
const rec = (v: unknown) => v as Record<string, unknown>
const fn = (v: unknown) => v as Fn

export default [
  // initWebGPU - called twice should not throw
  {
    fn: () => {
      initWebGPU()
      initWebGPU()
      return true
    },
    expect: true,
    info: 'calling initWebGPU twice is safe',
  },
  // navigator.gpu is installed
  {
    fn: () => {
      initWebGPU()
      return navigator.gpu !== undefined
    },
    expect: true,
    info: 'navigator.gpu is installed after initWebGPU',
  },
  // window.navigator.gpu is the same object
  {
    fn: () => {
      initWebGPU()
      return window.navigator.gpu === navigator.gpu
    },
    expect: true,
    info: 'window.navigator.gpu is the same object as navigator.gpu',
  },
  // getPreferredCanvasFormat
  {
    fn: () => gpu().getPreferredCanvasFormat(),
    expect: 'bgra8unorm',
    info: 'navigator.gpu.getPreferredCanvasFormat() returns bgra8unorm',
  },
  // requestAdapter resolves a fake adapter with features and limits
  {
    fn: async () => {
      initWebGPU()
      const adapter = await gpu().requestAdapter()
      const features = rec(adapter).features as Set<string>
      const limits = rec(adapter).limits as Record<string, number>
      return {
        hasAdapter: !!adapter,
        hasCore: features.has('core-features-and-limits'),
        maxTextureSize: limits.maxTextureDimension2D,
        info: rec(adapter).info,
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.hasAdapter === true &&
      v.hasCore === true &&
      v.maxTextureSize === FAKE_WEBGPU_LIMITS.maxTextureDimension2D &&
      is.object(v.info),
    info: 'requestAdapter() resolves an adapter with features, limits and info',
  },
  // requestAdapter returns the shared adapter on repeated calls
  {
    fn: async () => {
      initWebGPU()
      const a1 = await gpu().requestAdapter()
      const a2 = await gpu().requestAdapter()
      return a1 === a2
    },
    expect: true,
    info: 'repeated requestAdapter() calls return the same adapter',
  },
  // adapter.requestDevice resolves the shared device
  {
    fn: async () => {
      initWebGPU()
      const adapter = await gpu().requestAdapter()
      const dev = await fn(rec(adapter).requestDevice)()
      return { dev, shared: getSharedFakeWebGPU().device }
    },
    expect: (v: { dev: unknown; shared: unknown }) => v.dev === v.shared,
    info: 'adapter.requestDevice() resolves the shared device',
  },
  // requestAdapterInfo
  {
    fn: async () => {
      initWebGPU()
      const info = await gpu().requestAdapterInfo()
      return info.vendor
    },
    expect: 'FakeGPU',
    info: 'requestAdapterInfo() resolves adapter info',
  },
  // device features include every feature three.js probes
  {
    fn: () => {
      const features = device().features
      return FAKE_WEBGPU_FEATURES.every(f => features.has(f))
    },
    expect: true,
    info: 'device.features contains the full feature set',
  },
  // device limits match the spec core limits
  {
    fn: () => {
      const limits = device().limits
      return limits.maxSampleCount === 4 && limits.maxUniformBufferBindingSize === 65536
    },
    expect: true,
    info: 'device.limits report spec core limits',
  },
  // device.lost is a pending promise until destroy
  {
    fn: async () => {
      const d = device()
      let settled = false
      d.lost.then(info => {
        settled = true
        return info.reason
      })
      await new Promise(resolve => setTimeout(resolve, 5))
      const notLost = !settled
      const fresh = createFakeWebGPUDevice() as unknown as FakeDevice
      fresh.destroy()
      const reason = (await fresh.lost).reason
      return { notLost, reason }
    },
    expect: (v: { notLost: boolean; reason: string }) =>
      v.notLost === true && v.reason === 'destroyed',
    info: 'device.lost stays pending until destroy() resolves it with reason destroyed',
  },
  // error scopes
  {
    fn: () => {
      const d = device()
      d.pushErrorScope('validation')
      return d.popErrorScope().then(err => err === null)
    },
    expect: true,
    info: 'pushErrorScope/popErrorScope work, popErrorScope resolves null',
  },
  // canvas.getContext("webgpu") returns the same context on repeated calls
  {
    fn: () => {
      initWebGPU()
      const c = document.createElement('canvas')
      const a = c.getContext('webgpu')
      const b = c.getContext('webgpu')
      return !!a && a === b
    },
    expect: true,
    info: 'canvas.getContext("webgpu") returns the same context on repeated calls',
  },
  // different canvases get different contexts
  {
    fn: () => {
      initWebGPU()
      const c1 = document.createElement('canvas')
      const c2 = document.createElement('canvas')
      const ctx1 = c1.getContext('webgpu')
      const ctx2 = c2.getContext('webgpu')
      return !!ctx1 && !!ctx2 && ctx1 !== ctx2
    },
    expect: true,
    info: 'different canvases get different webgpu contexts',
  },
  // other context types still work (webgl via initWebGL composes)
  {
    fn: () => {
      initWebGL()
      initWebGPU()
      initWebGL()
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2')
      const webgpu = c.getContext('webgpu')
      return !!gl && !!webgpu
    },
    expect: true,
    info: 'initWebGL and initWebGPU compose on the same canvas',
  },
  // 2d context is not affected
  {
    fn: () => {
      initWebGPU()
      const c = document.createElement('canvas')
      return !!c.getContext('2d')
    },
    expect: true,
    info: 'canvas.getContext("2d") still works after initWebGPU',
  },
  // configure records the format, getCurrentTexture is sized to the canvas
  {
    fn: () => {
      initWebGPU()
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 32
      const ctx = rec(c.getContext('webgpu'))
      fn(ctx.configure)({ device: device(), format: 'rgba16float', alphaMode: 'premultiplied' })
      const texture = rec(fn(ctx.getCurrentTexture)())
      return {
        format: ctx.format,
        width: texture.width,
        height: texture.height,
        view: rec(fn(texture.createView)()).format,
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.format === 'rgba16float' && v.width === 64 && v.height === 32 && v.view === 'rgba16float',
    info: 'configure() records the format, getCurrentTexture() is sized to the canvas',
  },
  // buffer mapAsync/getMappedRange/unmap
  {
    fn: async () => {
      const d = device()
      const buffer = d.createBuffer({ size: 64, usage: 1 })
      await fn(buffer.mapAsync)(1)
      const mapped = fn(buffer.getMappedRange)() as ArrayBuffer
      fn(buffer.unmap)()
      const sized = fn(d.createBuffer({ size: 100 }).getMappedRange)(20, 10) as ArrayBuffer
      return {
        mappedSize: mapped.byteLength,
        sizedSize: sized.byteLength,
        isAB: mapped instanceof ArrayBuffer,
      }
    },
    expect: (v: { mappedSize: number; sizedSize: number; isAB: boolean }) =>
      v.mappedSize === 64 && v.sizedSize === 10 && v.isAB === true,
    info: 'buffer mapAsync/getMappedRange return zero-filled ArrayBuffer',
  },
  // texture echoes its descriptor
  {
    fn: () => {
      const d = device()
      const t = d.createTexture({
        size: { width: 16, height: 8, depthOrArrayLayers: 4 },
        format: 'rgba8unorm',
        sampleCount: 4,
      })
      const view = rec(fn(t.createView)({ baseArrayLayer: 1 }))
      return {
        width: t.width,
        height: t.height,
        layers: t.depthOrArrayLayers,
        samples: t.sampleCount,
        viewLayer: view.baseArrayLayer,
      }
    },
    expect: (v: Record<string, unknown>) =>
      v.width === 16 && v.height === 8 && v.layers === 4 && v.samples === 4 && v.viewLayer === 1,
    info: 'createTexture echoes the descriptor, createView echoes view properties',
  },
  // shader module compiles
  {
    fn: async () => {
      const d = device()
      const module = d.createShaderModule({ code: '@vertex fn main() {}' })
      const info = await fn(module.getCompilationInfo)()
      return { success: rec(info).isSuccess, code: module.code }
    },
    expect: (v: { success: unknown; code: string }) =>
      v.success === true && v.code.startsWith('@vertex'),
    info: 'createShaderModule compiles successfully with the code intact',
  },
  // pipeline creation (sync and async)
  {
    fn: async () => {
      const d = device()
      const layout = d.createPipelineLayout({ bindGroupLayouts: [] })
      const module = d.createShaderModule({ code: '' })
      const pipeline = d.createRenderPipeline({
        label: 'test',
        layout,
        vertex: { module, entryPoint: 'main' },
      })
      const asyncPipeline = await d.createComputePipelineAsync({
        label: 'test-async',
        layout,
        compute: { module, entryPoint: 'main' },
      })
      return { label: pipeline.label, asyncLabel: asyncPipeline.label }
    },
    expect: (v: { label: string; asyncLabel: string }) =>
      v.label === 'test' && v.asyncLabel === 'test-async',
    info: 'createRenderPipeline and createComputePipelineAsync return pipelines',
  },
  // full render pass lifecycle
  {
    fn: () => {
      const d = device()
      const encoder = d.createCommandEncoder({ label: 'encoder' })
      const texture = d.createTexture({ size: { width: 4, height: 4 } })
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: fn(texture.createView)(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
          },
        ],
      })
      pass.setViewport(0, 0, 4, 4, 0, 1)
      pass.setScissorRect(0, 0, 4, 4)
      pass.setVertexBuffer(0, d.createBuffer({ size: 8 }))
      pass.draw(3)
      pass.end()
      const buffer = encoder.finish()
      d.queue.submit([buffer])
      return buffer !== null
    },
    expect: true,
    info: 'command encoder / render pass / queue.submit lifecycle does not throw',
  },
  // compute pass lifecycle
  {
    fn: () => {
      const d = device()
      const encoder = d.createCommandEncoder()
      const pass = encoder.beginComputePass({})
      pass.dispatchWorkgroups(1, 2, 3)
      pass.end()
      const bundle = d.createCommandEncoder().beginRenderBundleEncoder({}).finish()
      return !!bundle
    },
    expect: true,
    info: 'compute pass and render bundle encoder lifecycle does not throw',
  },
  // queue writeBuffer is a no-op that accepts real data
  {
    fn: () => {
      const q = createFakeGPUQueue() as unknown as FakeDevice['queue']
      const d = device()
      const buffer = d.createBuffer({ size: 8 })
      q.writeBuffer(buffer, 0, new Float32Array(2), 0, 8)
      return true
    },
    expect: true,
    info: 'queue.writeBuffer accepts real typed data',
  },
  // query sets
  {
    fn: () => {
      const d = device()
      const qs = d.createQuerySet({ type: 'occlusion', count: 2 })
      fn(qs.destroy)()
      return qs.count === 2 && qs.type === 'occlusion'
    },
    expect: true,
    info: 'createQuerySet echoes the descriptor',
  },
  // fakes are not thenable
  {
    fn: () => {
      const d = device() as unknown as Record<string, unknown>
      return d.then === undefined
    },
    expect: true,
    info: 'device is not thenable',
  },
  // unknown methods are no-ops (resilience, like the WebGL shim)
  {
    fn: () => {
      const d = device() as unknown as Record<string, unknown>
      fn(d.someFutureMethod)()
      return true
    },
    expect: true,
    info: 'unknown device methods are no-ops',
  },
  // createFakeWebGPUAdapter without a device creates a fresh device
  {
    fn: async () => {
      const adapter = createFakeWebGPUAdapter()
      const dev = await fn(rec(adapter).requestDevice)()
      return dev !== getSharedFakeWebGPU().device
    },
    expect: true,
    info: 'standalone adapter creates its own device',
  },
  // createFakeWebGPU without an adapter creates a fresh adapter
  {
    fn: async () => {
      const gpuObject = createFakeWebGPU()
      const adapter = await fn(rec(gpuObject).requestAdapter)()
      return adapter !== getSharedFakeWebGPU().adapter
    },
    expect: true,
    info: 'standalone GPU object creates its own adapter',
  },
  // createFakeGPUCanvasContext tracks canvas resizes
  {
    fn: () => {
      const c = document.createElement('canvas')
      c.width = 10
      c.height = 10
      const ctx = createFakeGPUCanvasContext(c)
      c.width = 40
      const texture = rec(fn(rec(ctx).getCurrentTexture)())
      return texture.width === 40
    },
    expect: true,
    info: 'getCurrentTexture() reflects canvas size changes',
  },
] satisfies TestCase[]

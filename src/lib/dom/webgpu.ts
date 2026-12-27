/**
 * Fake WebGPU API for testing libraries that construct real WebGPU renderers
 * (three.js WebGPURenderer, ...) in the happy-dom environment.
 *
 * The fake provides the API surface those renderers probe in their
 * constructors and render loops:
 *
 * - navigator.gpu (GPU): requestAdapter / requestAdapterInfo /
 *   getPreferredCanvasFormat
 * - GPUAdapter: requestDevice, the full feature set, core limits
 * - GPUDevice: the create* API, queue, error scopes, lost
 * - GPUCanvasContext: configure / getCurrentTexture
 * - buffers, textures, views, encoders, passes: plain objects with the
 *   properties renderer code reads; everything else is a no-op
 *
 * Rendering produces no pixels — this is for exercising renderer
 * construction, pipeline creation and draw-call paths, not for asserting
 * on output.
 */

import is from '@magic/types'

import { isArr, isObj } from '../guards.js'

export type FakeGPUObject = Record<string | number, unknown>

/** Read an optional string field from a loose descriptor (type-checked). */
const strField = (o: Record<string | number, unknown>, key: string): string | undefined => {
  const v = o[key]
  return is.string(v) ? v : undefined
}

/** Read an optional number field from a loose descriptor (type-checked). */
const numField = (o: Record<string | number, unknown>, key: string): number | undefined => {
  const v = o[key]
  return is.number(v) ? v : undefined
}

type GPUAdapterInfo = {
  vendor: string
  architecture: string
  description: string
  device: string
}

const ADAPTER_INFO: GPUAdapterInfo = {
  vendor: 'FakeGPU',
  architecture: '',
  description: 'FakeGPU 1.0 (test)',
  device: '',
}

/**
 * The full WebGPU feature set (core + every extension three.js probes).
 * The fake device supports everything, so feature probes never take a
 * fallback path.
 */
export const FAKE_WEBGPU_FEATURES: string[] = [
  'core-features-and-limits',
  'shader-f16',
  'depth32float-stencil8',
  'texture-compression-bc',
  'texture-compression-etc2',
  'texture-compression-astc',
  'timestamp-query',
  'indirect-first-instance',
  'rg11b10ufloat-renderable',
  'bgra8unorm-storage',
  'float32-filterable',
  'float32-blendable',
  'clip-distances',
  'dual-source-blending',
  'subgroups',
  'rgba16float-storage',
  'multiview',
  'depth-clip-control',
  'texture-formats-tier1',
  'texture-formats-tier2',
]

/**
 * The WebGPU spec's core limits — the values every conformant device
 * reports.
 */
export const FAKE_WEBGPU_LIMITS: Record<string, number> = {
  maxTextureDimension1D: 8192,
  maxTextureDimension2D: 8192,
  maxTextureDimension3D: 2048,
  maxTextureArrayLayers: 256,
  maxBindGroups: 4,
  maxBindGroupsPlusVertexBuffers: 8,
  maxBindingsPerBindGroup: 1000,
  maxDynamicUniformOffsetsPerDraw: 8,
  maxUniformBufferBindingSize: 65536,
  maxStorageBufferBindingSize: 134217728,
  maxVertexBuffers: 8,
  minUniformBufferOffsetAlignment: 256,
  minStorageBufferOffsetAlignment: 256,
  maxVertexAttributes: 16,
  maxVertexBufferArrayStride: 2048,
  maxUniformBuffersPerRenderPipeline: 8,
  maxSamplersPerBindGroup: 16,
  maxSampledTexturesPerBindGroup: 16,
  maxStorageBuffersPerBindGroup: 8,
  maxStorageTexturesPerBindGroup: 8,
  maxTotalTexturesPerStagePerPipeline: 128,
  maxTotalSamplersPerStagePerPipeline: 16,
  maxStorageBuffersAndTexturesPerStagePerPipeline: 12,
  maxColorAttachments: 8,
  maxColorAttachmentBytesPerSample: 32,
  maxSampleCount: 4,
  maxSubgroupSize: 4,
}

/**
 * Wrap a fake GPU object so unknown method calls are no-ops, the same way
 * the fake WebGL context is resilient (see webgl.ts). Known properties (and
 * Object.prototype methods) resolve normally, unknown string properties
 * become no-op functions, and `then` stays undefined so fakes are never
 * thenable.
 */
const withFallback = <T extends FakeGPUObject>(target: T): T =>
  new Proxy(target, {
    get(t, prop) {
      if (!is.symbol(prop) && prop in t) {
        return t[prop]
      }
      if (is.string(prop) && prop !== 'then') {
        return () => {}
      }
      return undefined
    },
    set() {
      return true
    },
  })

/**
 * A fake GPUTextureView.
 */
const createFakeGPUTextureView = (
  descriptor: Record<string, unknown> = {},
  texture: FakeGPUObject = {},
): FakeGPUObject =>
  withFallback({
    dimension: strField(descriptor, 'dimension') ?? '2d',
    baseMipLevel: numField(descriptor, 'baseMipLevel') ?? 0,
    mipLevelCount:
      numField(descriptor, 'mipLevelCount') ?? numField(texture, 'mipLevelCount') ?? 1,
    baseArrayLayer: numField(descriptor, 'baseArrayLayer') ?? 0,
    arrayLayerCount: numField(descriptor, 'arrayLayerCount') ?? 1,
    format: strField(texture, 'format') ?? 'rgba8unorm',
    label: strField(descriptor, 'label') ?? '',
    destroy() {},
  })

/**
 * A fake GPUBuffer. mapAsync()/getMappedRange() return zero-filled data so
 * readback paths (occlusion queries, attribute readback) can run end to
 * end.
 */
const createFakeGPUBuffer = (descriptor: Record<string, unknown> = {}): FakeGPUObject => {
  const size = numField(descriptor, 'size') ?? 0
  // let mapped = false
  const buffer: FakeGPUObject = {
    size,
    usage: numField(descriptor, 'usage') ?? 0,
    label: strField(descriptor, 'label') ?? '',
    mapAsync() {
      // mapped = true
      return Promise.resolve()
    },
    getMappedRange(byteOffset = 0, byteLength?: number) {
      // mapped = true
      return new ArrayBuffer(byteLength ?? size - byteOffset)
    },
    // unmap() {
    //   mapped = false
    // },
    // destroy() {
    //   mapped = false
    // },
  }
  return withFallback(buffer)
}

/**
 * A fake GPUTexture echoing its descriptor; createView() returns fake
 * views.
 */
const createFakeGPUTexture = (descriptor: Record<string, unknown> = {}): FakeGPUObject => {
  const size = isObj(descriptor.size) ? descriptor.size : { width: 1, height: 1 }
  const texture: FakeGPUObject = {
    width: size.width,
    height: size.height,
    depthOrArrayLayers: size.depthOrArrayLayers ?? size.depth ?? 1,
    mipLevelCount: numField(descriptor, 'mipLevelCount') ?? 1,
    sampleCount: numField(descriptor, 'sampleCount') ?? 1,
    format: strField(descriptor, 'format') ?? 'rgba8unorm',
    dimension: strField(descriptor, 'dimension') ?? '2d',
    usage: numField(descriptor, 'usage') ?? 0,
    label: strField(descriptor, 'label') ?? '',
    createView(viewDescriptor: Record<string, unknown> = {}) {
      return createFakeGPUTextureView(viewDescriptor, texture)
    },
    destroy() {},
  }
  return withFallback(texture)
}

/**
 * A fake GPUExternalTexture (video/XR textures).
 */
const createFakeGPUExternalTexture = (descriptor: Record<string, unknown> = {}): FakeGPUObject =>
  withFallback({
    source: descriptor.source ?? null,
    label: strField(descriptor, 'label') ?? '',
    createView(viewDescriptor: Record<string, unknown> = {}) {
      return createFakeGPUTextureView(viewDescriptor, {})
    },
    destroy() {},
  })

/**
 * A fake GPUShaderModule whose compilation "succeeds" with no messages.
 */
const createFakeGPUShaderModule = (descriptor: Record<string, unknown> = {}): FakeGPUObject =>
  withFallback({
    code: strField(descriptor, 'code') ?? '',
    label: strField(descriptor, 'label') ?? '',
    getCompilationInfo() {
      return Promise.resolve({ messages: [], isSuccess: true })
    },
    destroy() {},
  })

/**
 * A fake GPURenderPipeline / GPUComputePipeline.
 */
const createFakeGPUPipeline = (descriptor: Record<string, unknown> = {}): FakeGPUObject => {
  const layout = isObj(descriptor.layout) ? descriptor.layout : undefined
  const layouts = isArr(layout?.bindGroupLayouts) ? layout.bindGroupLayouts : []
  return withFallback({
    label: strField(descriptor, 'label') ?? '',
    layout: layout ?? null,
    getBindGroupLayout(index: number) {
      return layouts[index] ?? layouts[0] ?? null
    },
    destroy() {},
  })
}

/**
 * A fake GPURenderPassEncoder — every state-setting and draw method is a
 * no-op.
 */
const createFakeGPURenderPassEncoder = (): FakeGPUObject =>
  withFallback({
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer() {},
    setIndexBuffer() {},
    draw() {},
    drawIndexed() {},
    drawIndirect() {},
    drawIndexedIndirect() {},
    setBlendConstant() {},
    setStencilReference() {},
    setViewport() {},
    setScissorRect() {},
    executeBundles() {},
    pushDebugGroup() {},
    popDebugGroup() {},
    insertDebugMarker() {},
    endOcclusionQuery() {},
    end() {},
  })

/**
 * A fake GPUComputePassEncoder.
 */
const createFakeGPUComputePassEncoder = (): FakeGPUObject =>
  withFallback({
    setPipeline() {},
    setBindGroup() {},
    dispatchWorkgroups() {},
    pushDebugGroup() {},
    popDebugGroup() {},
    insertDebugMarker() {},
    end() {},
  })

/**
 * A fake GPURenderBundleEncoder; finish() returns a fake GPURenderBundle.
 */
const createFakeGPURenderBundleEncoder = (): FakeGPUObject =>
  withFallback({
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer() {},
    setIndexBuffer() {},
    draw() {},
    drawIndexed() {},
    finish() {
      return withFallback({})
    },
  })

/**
 * A fake GPUCommandEncoder; finish() returns a fake GPUCommandBuffer.
 */
const createFakeGPUCommandEncoder = (descriptor: Record<string, unknown> = {}): FakeGPUObject =>
  withFallback({
    label: strField(descriptor, 'label') ?? '',
    beginRenderPass(_renderPassDescriptor: Record<string, unknown> = {}) {
      return createFakeGPURenderPassEncoder()
    },
    beginComputePass(_computePassDescriptor: Record<string, unknown> = {}) {
      return createFakeGPUComputePassEncoder()
    },
    beginRenderBundleEncoder(_bundleDescriptor: Record<string, unknown> = {}) {
      return createFakeGPURenderBundleEncoder()
    },
    copyBufferToBuffer() {},
    copyTextureToBuffer() {},
    copyBufferToTexture() {},
    copyTextureToTexture() {},
    copyExternalImageToTexture() {},
    clearBuffer() {},
    resolveQuerySet() {},
    finish(_commandBufferDescriptor: Record<string, unknown> = {}) {
      return withFallback({ label: '' })
    },
  })

/**
 * A fake GPUQueue — writeBuffer()/submit() are no-ops.
 */
export const createFakeGPUQueue = (): FakeGPUObject =>
  withFallback({
    onuncapturederror: null,
    writeBuffer() {},
    submit() {},
  })

/**
 * A fake GPUDevice.
 *
 * - features/limits come from the arguments (defaults: full feature set,
 *   spec core limits)
 * - lost stays pending until destroy()
 * - error scopes push nothing and pop null
 */
export const createFakeWebGPUDevice = (
  features: readonly string[] = FAKE_WEBGPU_FEATURES,
  limits: Record<string, number> = FAKE_WEBGPU_LIMITS,
): FakeGPUObject => {
  let resolveLost: (info: { reason: string; message: string }) => void
  let resolveDestroyed: () => void
  const lost = new Promise<{ reason: string; message: string }>(resolve => {
    resolveLost = resolve
  })
  const destroyed = new Promise<void>(resolve => {
    resolveDestroyed = resolve
  })
  const device: FakeGPUObject = {
    label: '',
    features: new Set(features),
    limits: { ...limits },
    queue: createFakeGPUQueue(),
    lost,
    destroyed,
    onuncapturederror: null,
    ondevicelost: null,
    forceFallbackAdapter: false,
    requestAdapterInfo() {
      return Promise.resolve({ ...ADAPTER_INFO })
    },
    pushErrorScope() {},
    popErrorScope() {
      return Promise.resolve(null)
    },
    destroy() {
      resolveDestroyed()
      resolveLost({ reason: 'destroyed', message: 'device destroyed' })
    },
    createBuffer(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUBuffer(descriptor)
    },
    createTexture(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUTexture(descriptor)
    },
    createSampler(descriptor: Record<string, unknown> = {}) {
      return withFallback({ label: strField(descriptor, 'label') ?? '' })
    },
    createShaderModule(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUShaderModule(descriptor)
    },
    createBindGroupLayout(descriptor: Record<string, unknown> = {}) {
      return withFallback({
        label: strField(descriptor, 'label') ?? '',
        entries: isArr(descriptor.entries) ? descriptor.entries : [],
        destroy() {},
      })
    },
    createPipelineLayout(descriptor: Record<string, unknown> = {}) {
      return withFallback({
        label: strField(descriptor, 'label') ?? '',
        bindGroupLayouts: isArr(descriptor.bindGroupLayouts) ? descriptor.bindGroupLayouts : [],
        destroy() {},
      })
    },
    createBindGroup(descriptor: Record<string, unknown> = {}) {
      return withFallback({
        label: strField(descriptor, 'label') ?? '',
        layout: descriptor.layout ?? null,
        entries: isArr(descriptor.entries) ? descriptor.entries : [],
        destroy() {},
      })
    },
    createRenderPipeline(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUPipeline(descriptor)
    },
    createRenderPipelineAsync(descriptor: Record<string, unknown> = {}) {
      return Promise.resolve(createFakeGPUPipeline(descriptor))
    },
    createComputePipeline(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUPipeline(descriptor)
    },
    createComputePipelineAsync(descriptor: Record<string, unknown> = {}) {
      return Promise.resolve(createFakeGPUPipeline(descriptor))
    },
    createCommandEncoder(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUCommandEncoder(descriptor)
    },
    createQuerySet(descriptor: Record<string, unknown> = {}) {
      return withFallback({
        type: strField(descriptor, 'type') ?? 'occlusion',
        count: numField(descriptor, 'count') ?? 0,
        label: strField(descriptor, 'label') ?? '',
        destroy() {},
      })
    },
    createExternalTexture(descriptor: Record<string, unknown> = {}) {
      return createFakeGPUExternalTexture(descriptor)
    },
    importExternalTexture(sourceOrDescriptor: Record<string, unknown> = {}) {
      return createFakeGPUExternalTexture(sourceOrDescriptor)
    },
  }
  return withFallback(device)
}

/**
 * A fake GPUAdapter whose requestDevice() resolves the given device (or a
 * fresh one).
 */
export const createFakeWebGPUAdapter = (
  device: FakeGPUObject | null = null,
  features: readonly string[] = FAKE_WEBGPU_FEATURES,
  limits: Record<string, number> = FAKE_WEBGPU_LIMITS,
): FakeGPUObject =>
  withFallback({
    info: { ...ADAPTER_INFO },
    features: new Set(features),
    limits: { ...limits },
    isFallbackAdapter: false,
    requestDevice(_deviceDescriptor: Record<string, unknown> = {}) {
      return Promise.resolve(device ?? createFakeWebGPUDevice())
    },
    requestAdapterInfo() {
      return Promise.resolve({ ...ADAPTER_INFO })
    },
  })

/**
 * A fake GPU (the navigator.gpu object).
 */
export const createFakeWebGPU = (adapter: FakeGPUObject | null = null): FakeGPUObject =>
  withFallback({
    requestAdapter(_options: Record<string, unknown> = {}) {
      return Promise.resolve(adapter ?? createFakeWebGPUAdapter())
    },
    requestAdapterInfo() {
      return Promise.resolve({ ...ADAPTER_INFO })
    },
    getPreferredCanvasFormat() {
      return 'bgra8unorm'
    },
  })

/**
 * A fake GPUCanvasContext for a canvas. getCurrentTexture() returns a
 * texture sized to the canvas at call time.
 */
export const createFakeGPUCanvasContext = (canvas: HTMLCanvasElement): FakeGPUObject => {
  let current = canvas
  let format = 'bgra8unorm'
  const context: FakeGPUObject = {
    format,
    alphaMode: 'opaque',
    baseArrayLayer: 0,
    compatibilityMode: false,
    configure(config: Record<string, unknown> = {}) {
      if (is.string(config.format)) {
        format = config.format
        context.format = format
      }
      context.alphaMode = strField(config, 'alphaMode') ?? context.alphaMode
      context.baseArrayLayer = numField(config, 'baseArrayLayer') ?? 0
      context._config = config
    },
    getCurrentTexture() {
      return createFakeGPUTexture({
        size: { width: current.width, height: current.height },
        format,
        // GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
        usage: 2 | 8,
      })
    },
    setCanvas(next: HTMLCanvasElement) {
      current = next
    },
  }
  return withFallback(context)
}

type FakeCanvas = HTMLCanvasElement & { __fakeWebGPU?: FakeGPUObject }

let installed = false

/**
 * The globalThis slot holding the shared fake GPU world. Exported so the
 * isolation snapshot machinery can skip it (see skipProps): deepClone drops
 * the fakes' methods, and restoring that shell over the live world breaks
 * every later gpu()/device() user.
 */
export const FAKE_WEBGPU_KEY = Symbol.for('@magic/test.fake-webgpu')

/**
 * The single shared fake GPU world installed by initWebGPU — one device,
 * one adapter, one navigator.gpu, so repeated requestAdapter() calls are
 * consistent.
 */
type SharedFakeWebGPU = {
  gpu: FakeGPUObject
  adapter: FakeGPUObject
  device: FakeGPUObject
}

const isSharedWorld = (v: unknown): v is SharedFakeWebGPU =>
  isObj(v) && 'gpu' in v && 'adapter' in v && 'device' in v

export const getSharedFakeWebGPU = (): SharedFakeWebGPU => {
  const g = globalThis as Record<PropertyKey, unknown>
  const shared = g[FAKE_WEBGPU_KEY]
  if (isSharedWorld(shared)) {
    return shared
  }
  const device = createFakeWebGPUDevice()
  const adapter = createFakeWebGPUAdapter(device)
  const value: SharedFakeWebGPU = { gpu: createFakeWebGPU(adapter), adapter, device }
  g[FAKE_WEBGPU_KEY] = value
  return value
}

/**
 * Patch navigator.gpu and HTMLCanvasElement.prototype.getContext so
 * 'webgpu' returns a fake GPUCanvasContext (the same object on repeated
 * calls for a canvas).
 *
 * Composes with initWebGL in either order: each shim keeps delegating the
 * context types the other handles to the previously installed
 * implementation.
 *
 * No-op if already installed.
 */
export const initWebGPU = (): void => {
  if (installed) {
    return
  }
  installed = true
  const { gpu } = getSharedFakeWebGPU()

  // install on every navigator in play (globalThis and the happy-dom
  // window are the same object once initDOM ran, but initWebGPU must not
  // depend on that)
  const navigators: Navigator[] = []
  const g = globalThis as { navigator?: Navigator; window?: { navigator?: Navigator } }
  if (g.navigator) {
    navigators.push(g.navigator)
  }
  if (g.window?.navigator && g.window.navigator !== g.navigator) {
    navigators.push(g.window.navigator)
  }
  for (const navigator of navigators) {
    Object.defineProperty(navigator, 'gpu', {
      value: gpu,
      writable: true,
      configurable: true,
      enumerable: true,
    })
  }

  if (is.undefined(HTMLCanvasElement)) {
    return
  }
  type FakeCanvasProto = {
    getContext: ((this: FakeCanvas, type?: string | null, attrs?: unknown) => unknown) | undefined
  }
  const proto = HTMLCanvasElement.prototype as unknown as FakeCanvasProto
  const orig = proto.getContext
  proto.getContext = function (this: FakeCanvas, type?: string | null, attrs?: unknown): unknown {
    if (type === 'webgpu') {
      if (!this.__fakeWebGPU) {
        this.__fakeWebGPU = createFakeGPUCanvasContext(this)
      }
      return this.__fakeWebGPU
    }
    return orig ? orig.call(this, type ?? '2d', attrs) : null
  }
}

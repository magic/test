import type { Test } from '#src/types.js'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
import {
  createFakeGPUCanvasContext,
  createFakeGPUQueue,
  createFakeWebGPU,
  createFakeWebGPUAdapter,
  createFakeWebGPUDevice,
  getSharedFakeWebGPU,
} from '#src/lib/dom/webgpu.js'

/**
 * The fakes are `Record<string, unknown>` proxies, so every member read is
 * `unknown`. These helpers keep the call sites readable without `any`.
 */
type Fake = Record<string | number, unknown>

/** calls a factory method and returns the created fake */
const make = (target: Fake, method: string, descriptor: Record<string, unknown> = {}): Fake =>
  (target[method] as (d?: Record<string, unknown>) => Fake)(descriptor)

/** calls an async factory method and returns the resolved fake */
const makeAsync = async (
  target: Fake,
  method: string,
  descriptor: Record<string, unknown> = {},
): Promise<Fake> =>
  await (target[method] as (d?: Record<string, unknown>) => Promise<Fake>)(descriptor)

/** calls an async method and returns its resolved value */
const callAsync = async (target: Fake, method: string, ...args: unknown[]): Promise<unknown> =>
  await (target[method] as (...a: unknown[]) => Promise<unknown>)(...args)

/** reads a property of a fake */
const prop = <T>(target: Fake, key: string): T => target[key] as T

/** calls a (no-op) method, reporting whether it exists */
const call = (target: Fake, method: string, ...args: unknown[]): boolean => {
  const fn = target[method]
  if (!is.fn(fn)) {
    return false
  }
  ;(fn as (...a: unknown[]) => unknown).apply(target, args)
  return true
}

const device = createFakeWebGPUDevice() as Fake

export default [
  {
    fn: () => {
      const buffer = make(device, 'createBuffer', { size: 64, usage: 1, label: 'b' })
      return {
        size: prop<number>(buffer, 'size'),
        usage: prop<number>(buffer, 'usage'),
        label: prop<string>(buffer, 'label'),
        mapped: (buffer.getMappedRange as (o?: number, l?: number) => ArrayBuffer)(0, 16)
          .byteLength,
        whole: (buffer.getMappedRange as () => ArrayBuffer)().byteLength,
      }
    },
    expect: has.properties({
      size: 64,
      usage: 1,
      label: 'b',
      mapped: 16,
      whole: 64,
    }),
    info: 'the fake GPUBuffer echoes its descriptor and hands out zero-filled ranges',
  },
  {
    fn: async () => {
      const buffer = make(device, 'createBuffer', { size: 32 })
      return { resolved: await callAsync(buffer, 'mapAsync') }
    },
    expect: has.property('resolved', is.undef),
    info: 'mapAsync resolves',
  },
  {
    fn: () => {
      const texture = make(device, 'createTexture', {
        size: { width: 8, height: 4, depthOrArrayLayers: 2 },
        format: 'rgba16float',
        mipLevelCount: 3,
        sampleCount: 4,
        usage: 2,
        label: 't',
      })
      const view = make(texture, 'createView', { dimension: '3d', baseArrayLayer: 1 })
      call(texture, 'destroy')
      return {
        width: prop<number>(texture, 'width'),
        height: prop<number>(texture, 'height'),
        layers: prop<number>(texture, 'depthOrArrayLayers'),
        mips: prop<number>(texture, 'mipLevelCount'),
        samples: prop<number>(texture, 'sampleCount'),
        format: prop<string>(texture, 'format'),
        usage: prop<number>(texture, 'usage'),
        label: prop<string>(texture, 'label'),
        viewDimension: prop<string>(view, 'dimension'),
        viewLayer: prop<number>(view, 'baseArrayLayer'),
        viewFormat: prop<string>(view, 'format'),
        viewMips: prop<number>(view, 'mipLevelCount'),
      }
    },
    expect: has.properties({
      width: 8,
      height: 4,
      layers: 2,
      mips: 3,
      samples: 4,
      format: 'rgba16float',
      usage: 2,
      label: 't',
      viewDimension: '3d',
      viewLayer: 1,
      viewFormat: 'rgba16float',
      viewMips: 3,
    }),
    info: 'the fake GPUTexture echoes its descriptor and creates descriptor-driven views',
  },
  {
    fn: () => {
      const sampler = make(device, 'createSampler', { label: 's' })
      const layout = make(device, 'createBindGroupLayout', { label: 'l', entries: [1, 2] })
      const pipelineLayout = make(device, 'createPipelineLayout', {
        label: 'pl',
        bindGroupLayouts: [layout],
      })
      const bindGroup = make(device, 'createBindGroup', { label: 'bg', layout, entries: [3] })
      const querySet = make(device, 'createQuerySet', { type: 'timestamp', count: 2 })
      for (const object of [sampler, layout, pipelineLayout, bindGroup, querySet]) {
        call(object, 'destroy')
      }
      return {
        sampler: prop<string>(sampler, 'label'),
        entries: prop<unknown[]>(layout, 'entries'),
        layouts: prop<unknown[]>(pipelineLayout, 'bindGroupLayouts'),
        bindGroupLayout: prop<Fake>(bindGroup, 'layout') === layout,
        queryType: prop<string>(querySet, 'type'),
        queryCount: prop<number>(querySet, 'count'),
      }
    },
    expect: has.properties({
      sampler: 's',
      entries: is.len.eq(2),
      layouts: is.len.eq(1),
      bindGroupLayout: true,
      queryType: 'timestamp',
      queryCount: 2,
    }),
    info: 'the fake device creates samplers, layouts, bind groups and query sets',
  },
  {
    fn: async () => {
      const shader = make(device, 'createShaderModule', { code: 'wgsl', label: 'sh' })
      const info = (await callAsync(shader, 'getCompilationInfo')) as {
        messages: unknown[]
        isSuccess: boolean
      }
      const bindGroupLayout = make(device, 'createBindGroupLayout', {})
      const pipelineLayout = make(device, 'createPipelineLayout', {
        bindGroupLayouts: [bindGroupLayout],
      })
      const pipeline = make(device, 'createRenderPipeline', {
        label: 'rp',
        layout: pipelineLayout,
      })
      const asyncPipeline = await makeAsync(device, 'createRenderPipelineAsync', {})
      const compute = make(device, 'createComputePipeline', { layout: pipelineLayout })
      const asyncCompute = await makeAsync(device, 'createComputePipelineAsync', {})
      call(shader, 'destroy')
      const getBindGroupLayout = (target: Fake, index: number): unknown =>
        (target.getBindGroupLayout as (i: number) => unknown)(index)
      return {
        code: prop<string>(shader, 'code'),
        messages: info.messages,
        isSuccess: info.isSuccess,
        keepsLayout: prop<Fake>(pipeline, 'layout') === pipelineLayout,
        bindGroupLayout: getBindGroupLayout(pipeline, 0) === bindGroupLayout,
        fallback: getBindGroupLayout(pipeline, 7) === bindGroupLayout,
        none: getBindGroupLayout(make(device, 'createRenderPipeline', {}), 0),
        asyncLabel: prop<string>(asyncPipeline, 'label'),
        computeLabel: prop<string>(compute, 'label'),
        asyncComputeIsObj: is.obj(asyncCompute),
      }
    },
    expect: has.properties({
      code: 'wgsl',
      messages: is.len.eq(0),
      isSuccess: true,
      keepsLayout: true,
      bindGroupLayout: true,
      fallback: true,
      none: null,
      asyncLabel: '',
      computeLabel: '',
      asyncComputeIsObj: true,
    }),
    info: 'shader modules compile successfully and pipelines resolve bind group layouts',
  },
  {
    fn: () => {
      const external = make(device, 'createExternalTexture', { source: 'video', label: 'ext' })
      const imported = make(device, 'importExternalTexture', { source: 'image' })
      const view = make(external, 'createView', {})
      call(external, 'destroy')
      return {
        source: prop<string>(external, 'source'),
        label: prop<string>(external, 'label'),
        viewDimension: prop<string>(view, 'dimension'),
        importedSource: prop<string>(imported, 'source'),
      }
    },
    expect: has.properties({
      source: 'video',
      label: 'ext',
      viewDimension: '2d',
      importedSource: 'image',
    }),
    info: 'external textures are created and imported',
  },
  {
    fn: () => {
      const encoder = make(device, 'createCommandEncoder', { label: 'enc' })
      const renderPass = make(encoder, 'beginRenderPass', {})
      const computePass = make(encoder, 'beginComputePass', {})
      const bundleEncoder = make(encoder, 'beginRenderBundleEncoder', {})
      const bundle = make(bundleEncoder, 'finish', {})
      const buffer = make(device, 'createBuffer', { size: 8 })

      const renderMethods = [
        'setPipeline',
        'setBindGroup',
        'setVertexBuffer',
        'setIndexBuffer',
        'draw',
        'drawIndexed',
        'drawIndirect',
        'drawIndexedIndirect',
        'setBlendConstant',
        'setStencilReference',
        'setViewport',
        'setScissorRect',
        'executeBundles',
        'pushDebugGroup',
        'popDebugGroup',
        'insertDebugMarker',
        'endOcclusionQuery',
        'end',
      ]
      const computeMethods = [
        'setPipeline',
        'setBindGroup',
        'dispatchWorkgroups',
        'pushDebugGroup',
        'popDebugGroup',
        'insertDebugMarker',
        'end',
      ]
      const bundleMethods = [
        'setPipeline',
        'setBindGroup',
        'setVertexBuffer',
        'setIndexBuffer',
        'draw',
        'drawIndexed',
      ]
      const encoderMethods = [
        'copyBufferToBuffer',
        'copyTextureToBuffer',
        'copyBufferToTexture',
        'copyTextureToTexture',
        'copyExternalImageToTexture',
        'clearBuffer',
        'resolveQuerySet',
      ]

      const allCalled = (target: Fake, methods: string[]): boolean =>
        methods.every(method => call(target, method))

      const commands = make(encoder, 'finish', {})

      return {
        label: prop<string>(encoder, 'label'),
        render: allCalled(renderPass, renderMethods),
        compute: allCalled(computePass, computeMethods),
        bundle: allCalled(bundleEncoder, bundleMethods),
        bundleIsObj: is.obj(bundle),
        encoder: allCalled(encoder, encoderMethods),
        commandLabel: prop<string>(commands, 'label'),
        bufferIsObj: is.obj(buffer),
      }
    },
    expect: has.properties({
      label: 'enc',
      render: true,
      compute: true,
      bundle: true,
      bundleIsObj: true,
      encoder: true,
      commandLabel: '',
      bufferIsObj: true,
    }),
    info: 'the fake command encoder records no-ops for every pass and copy method',
  },
  {
    fn: async () => {
      const queue = createFakeGPUQueue() as Fake
      const errorScope = await callAsync(device, 'popErrorScope')
      const adapterInfo = (await callAsync(device, 'requestAdapterInfo')) as {
        vendor?: string
      }
      call(device, 'pushErrorScope', 'validation')
      call(device, 'destroy')
      const lost = (await prop<Promise<{ reason: string }>>(device, 'lost')) as {
        reason: string
      }
      return {
        writeBuffer: is.fn(prop<Fake>(queue, 'writeBuffer')),
        submit: is.fn(prop<Fake>(queue, 'submit')),
        uncaptured: prop<unknown>(queue, 'onuncapturederror'),
        errorScope,
        adapterVendor: is.str(adapterInfo.vendor),
        lostReason: lost.reason,
        destroyed: is.instance(prop<Promise<void>>(device, 'destroyed'), Promise),
      }
    },
    expect: has.properties({
      writeBuffer: true,
      submit: true,
      uncaptured: null,
      errorScope: null,
      adapterVendor: true,
      lostReason: 'destroyed',
      destroyed: true,
    }),
    info: 'the fake queue and device lifecycle (error scopes, destroy, lost) behave',
  },
  {
    fn: async () => {
      const passed = createFakeWebGPUDevice(['f1'], { maxBufferSize: 1 }) as Fake
      const adapter = createFakeWebGPUAdapter(passed, ['f2'], { maxBufferSize: 2 }) as Fake
      const requested = (await callAsync(adapter, 'requestDevice', {})) as Fake
      const adapterInfo = (await callAsync(adapter, 'requestAdapterInfo', {})) as {
        vendor?: string
      }
      const gpu = createFakeWebGPU(adapter) as Fake
      const requestedAdapter = (await callAsync(gpu, 'requestAdapter', {})) as Fake
      return {
        sameDevice: requested === passed,
        features: prop<Set<string>>(adapter, 'features').has('f2'),
        limits: prop<Record<string, number>>(adapter, 'limits'),
        isFallback: prop<boolean>(adapter, 'isFallbackAdapter'),
        adapterInfoVendor: is.str(adapterInfo.vendor),
        gpuAdapter: requestedAdapter === adapter,
        format: (gpu.getPreferredCanvasFormat as () => string)(),
        gpuInfo: is.obj(await callAsync(gpu, 'requestAdapterInfo')),
        freshDevice: is.obj(await callAsync(createFakeWebGPUAdapter() as Fake, 'requestDevice')),
        freshAdapter: is.obj(await callAsync(createFakeWebGPU() as Fake, 'requestAdapter')),
      }
    },
    expect: has.properties({
      sameDevice: true,
      features: true,
      limits: has.property('maxBufferSize', 2),
      isFallback: false,
      adapterInfoVendor: true,
      gpuAdapter: true,
      format: 'bgra8unorm',
      gpuInfo: true,
      freshDevice: true,
      freshAdapter: true,
    }),
    info: 'adapter and gpu fakes resolve devices, adapters and adapter info',
  },
  {
    fn: () => {
      const canvas = document.createElement('canvas')
      canvas.width = 32
      canvas.height = 16
      const context = createFakeGPUCanvasContext(canvas) as Fake
      const first = make(context, 'getCurrentTexture') as Fake
      make(context, 'configure', {
        format: 'rgba16float',
        alphaMode: 'premultiplied',
        baseArrayLayer: 2,
      })
      const second = make(context, 'getCurrentTexture') as Fake
      make(context, 'configure', {})
      const next = document.createElement('canvas')
      next.width = 4
      next.height = 5
      call(context, 'setCanvas', next)
      const third = make(context, 'getCurrentTexture') as Fake
      return {
        alphaMode: prop<string>(context, 'alphaMode'),
        baseArrayLayer: prop<number>(context, 'baseArrayLayer'),
        firstWidth: prop<number>(first, 'width'),
        firstHeight: prop<number>(first, 'height'),
        firstFormat: prop<string>(first, 'format'),
        secondFormat: prop<string>(second, 'format'),
        configured: is.obj(prop<unknown>(context, '_config')),
        thirdWidth: prop<number>(third, 'width'),
        thirdHeight: prop<number>(third, 'height'),
        // configure({}) keeps the previous alphaMode but resets the layer
        resetAlpha: prop<string>(context, 'alphaMode'),
        resetLayer: prop<number>(context, 'baseArrayLayer'),
      }
    },
    expect: has.properties({
      alphaMode: 'premultiplied',
      baseArrayLayer: 0,
      firstWidth: 32,
      firstHeight: 16,
      firstFormat: 'bgra8unorm',
      secondFormat: 'rgba16float',
      configured: true,
      thirdWidth: 4,
      thirdHeight: 5,
      resetAlpha: 'premultiplied',
      resetLayer: 0,
    }),
    info: 'the fake canvas context tracks its configuration and canvas size',
  },
  {
    fn: () => {
      const shared = getSharedFakeWebGPU() as unknown as Fake
      const again = getSharedFakeWebGPU() as unknown as Fake
      return {
        same: shared === again,
        keys: Object.keys(shared).sort(),
        gpuIsObj: is.obj(prop<unknown>(shared, 'gpu')),
        adapterIsObj: is.obj(prop<unknown>(shared, 'adapter')),
        deviceIsObj: is.obj(prop<unknown>(shared, 'device')),
      }
    },
    expect: has.properties({
      same: true,
      keys: is.deep.equal(['adapter', 'device', 'gpu']),
      gpuIsObj: true,
      adapterIsObj: true,
      deviceIsObj: true,
    }),
    info: 'the shared fake GPU world is a stable singleton',
  },
  {
    fn: () => {
      const queue = createFakeGPUQueue() as Fake
      call(queue, 'someFutureApi')
      queue.label = 'settable'
      return {
        unknownIsFn: is.fn(prop<unknown>(queue, 'someFutureApi')),
        unknownCall: (queue.anotherUnknown as () => unknown)(),
        thenIsUndefined: prop<unknown>(queue, 'then') === undefined,
        // the set trap swallows writes, so unknown reads stay no-op functions
        swallowedSet: is.fn(prop<unknown>(queue, 'label')),
        symbolIsUndefined: (queue as Record<PropertyKey, unknown>)[Symbol.iterator] === undefined,
      }
    },
    expect: has.properties({
      unknownIsFn: true,
      unknownCall: is.undef,
      thenIsUndefined: true,
      swallowedSet: true,
      symbolIsUndefined: true,
    }),
    info: 'fake GPU objects swallow unknown methods and stay non-thenable',
  },
] satisfies Test[]

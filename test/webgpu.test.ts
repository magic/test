import type { TestCase } from '#src/types.js'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
import {
  createFakeGPUQueue,
  createFakeWebGPUDevice,
  createFakeWebGPUAdapter,
  createFakeWebGPU,
  createFakeGPUCanvasContext,
  getSharedFakeWebGPU,
  initWebGPU,
  FAKE_WEBGPU_FEATURES,
  FAKE_WEBGPU_LIMITS,
} from '#src/lib/dom/webgpu.js'

export default [
  {
    fn: () => ({
      createFakeGPUQueue,
      createFakeWebGPUDevice,
      createFakeWebGPUAdapter,
      createFakeWebGPU,
      createFakeGPUCanvasContext,
      getSharedFakeWebGPU,
      initWebGPU,
      FAKE_WEBGPU_FEATURES,
      FAKE_WEBGPU_LIMITS,
    }),
    expect: has.properties({
      createFakeGPUQueue: is.fn,
      createFakeWebGPUDevice: is.fn,
      createFakeWebGPUAdapter: is.fn,
      createFakeWebGPU: is.fn,
      createFakeGPUCanvasContext: is.fn,
      getSharedFakeWebGPU: is.fn,
      initWebGPU: is.fn,
      FAKE_WEBGPU_FEATURES: is.arr,
      FAKE_WEBGPU_LIMITS: is.obj,
    }),
    info: 'WebGPU exports are present and correct type',
  },
  {
    fn: () => {
      const queue = createFakeGPUQueue()
      const device = createFakeWebGPUDevice()
      const adapter = createFakeWebGPUAdapter()
      const gpu = createFakeWebGPU()
      const context = createFakeGPUCanvasContext(document.createElement('canvas'))
      const shared = getSharedFakeWebGPU()
      return { queue, device, adapter, gpu, context, shared }
    },
    expect: has.properties({
      queue: is.obj,
      device: is.obj,
      adapter: is.obj,
      gpu: is.obj,
      context: is.obj,
      shared: is.obj,
    }),
    info: 'WebGPU factory functions return objects',
  },
  {
    fn: () => {
      initWebGPU()
      return true
    },
    expect: true,
    info: 'initWebGPU runs without error',
  },
] satisfies TestCase[]

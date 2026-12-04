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
    fn: () => {
      // Verify all exports are functions / arrays
      const exports = {
        createFakeGPUQueue,
        createFakeWebGPUDevice,
        createFakeWebGPUAdapter,
        createFakeWebGPU,
        createFakeGPUCanvasContext,
        getSharedFakeWebGPU,
        initWebGPU,
        FAKE_WEBGPU_FEATURES,
        FAKE_WEBGPU_LIMITS,
      }

      Object.entries(exports).forEach(([name, fn]) => {
        if (name.startsWith('FAKE_')) {
          if (!Array.isArray(fn) && typeof fn !== 'object') {
            throw new Error(`${name} is not an array or object`)
          }
        } else {
          if (typeof fn !== 'function') {
            throw new Error(`${name} is not a function`)
          }
        }
      })
      return true
    },
    info: 'WebGPU exports are present and correct type',
  },
  {
    fn: () => {
      // Call each factory to ensure they return objects
      const queue = createFakeGPUQueue()
      const device = createFakeWebGPUDevice()
      const adapter = createFakeWebGPUAdapter()
      const gpu = createFakeWebGPU()
      const canvas = document.createElement('canvas')
      const context = createFakeGPUCanvasContext(canvas)
      const shared = getSharedFakeWebGPU()

      // basic shape checks
      if (typeof queue !== 'object' || queue === null) throw new Error('queue not object')
      if (typeof device !== 'object' || device === null) throw new Error('device not object')
      if (typeof adapter !== 'object' || adapter === null) throw new Error('adapter not object')
      if (typeof gpu !== 'object' || gpu === null) throw new Error('gpu not object')
      if (typeof context !== 'object' || context === null) throw new Error('context not object')
      if (typeof shared !== 'object' || shared === null) throw new Error('shared not object')
      return true
    },
    info: 'WebGPU factory functions return objects',
  },
  {
    fn: () => {
      // initWebGPU should not throw
      initWebGPU()
      return true
    },
    info: 'initWebGPU runs without error',
  },
]

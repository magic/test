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
export type FakeGPUObject = Record<string | number, unknown>;
/**
 * The full WebGPU feature set (core + every extension three.js probes).
 * The fake device supports everything, so feature probes never take a
 * fallback path.
 */
export declare const FAKE_WEBGPU_FEATURES: string[];
/**
 * The WebGPU spec's core limits — the values every conformant device
 * reports.
 */
export declare const FAKE_WEBGPU_LIMITS: Record<string, number>;
/**
 * A fake GPUQueue — writeBuffer()/submit() are no-ops.
 */
export declare const createFakeGPUQueue: () => FakeGPUObject;
/**
 * A fake GPUDevice.
 *
 * - features/limits come from the arguments (defaults: full feature set,
 *   spec core limits)
 * - lost stays pending until destroy()
 * - error scopes push nothing and pop null
 */
export declare const createFakeWebGPUDevice: (features?: readonly string[], limits?: Record<string, number>) => FakeGPUObject;
/**
 * A fake GPUAdapter whose requestDevice() resolves the given device (or a
 * fresh one).
 */
export declare const createFakeWebGPUAdapter: (device?: FakeGPUObject | null, features?: readonly string[], limits?: Record<string, number>) => FakeGPUObject;
/**
 * A fake GPU (the navigator.gpu object).
 */
export declare const createFakeWebGPU: (adapter?: FakeGPUObject | null) => FakeGPUObject;
/**
 * A fake GPUCanvasContext for a canvas. getCurrentTexture() returns a
 * texture sized to the canvas at call time.
 */
export declare const createFakeGPUCanvasContext: (canvas: HTMLCanvasElement) => FakeGPUObject;
/**
 * The globalThis slot holding the shared fake GPU world. Exported so the
 * isolation snapshot machinery can skip it (see skipProps): deepClone drops
 * the fakes' methods, and restoring that shell over the live world breaks
 * every later gpu()/device() user.
 */
export declare const FAKE_WEBGPU_KEY: unique symbol;
/**
 * The single shared fake GPU world installed by initWebGPU — one device,
 * one adapter, one navigator.gpu, so repeated requestAdapter() calls are
 * consistent.
 */
type SharedFakeWebGPU = {
    gpu: FakeGPUObject;
    adapter: FakeGPUObject;
    device: FakeGPUObject;
};
export declare const getSharedFakeWebGPU: () => SharedFakeWebGPU;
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
export declare const initWebGPU: () => void;
export {};

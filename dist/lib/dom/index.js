export {} from './types.js';
export { parsePngDimensions, createImagePolyfill } from './image.js';
export { createCanvasPolyfill } from './canvas.js';
export { createFakeWebGL2Context, initWebGL, initImageBitmap, initFakeXR } from './webgl.js';
export { initFakeAudio } from './audio.js';
export { FAKE_WEBGPU_FEATURES, FAKE_WEBGPU_LIMITS, createFakeGPUQueue, createFakeWebGPUDevice, createFakeWebGPUAdapter, createFakeWebGPU, createFakeGPUCanvasContext, getSharedFakeWebGPU, initWebGPU, } from './webgpu.js';
export { initWorkerShim } from './worker.js';
export { initMaplibre } from './maplibre.js';
import { initGlobals, hasTrackedTimerGlobals, armDomLazy, freezeRaf, unfreezeRaf, } from './globals.js';
export { initGlobals, hasTrackedTimerGlobals, armDomLazy, freezeRaf, unfreezeRaf };
export const initDOM = () => {
    return initGlobals();
};
export const getDocument = () => {
    const { document } = initGlobals();
    return document;
};
export const getWindow = () => {
    const { window } = initGlobals();
    return window;
};
//# sourceMappingURL=index.js.map
/**
 * Fake WebGL2 context for testing libraries that create real GL renderers
 * (three.js, maplibre-gl, deck.gl, ...) in the happy-dom environment.
 *
 * The context is Proxy-based: unknown calls are no-ops, constants resolve to
 * named sentinels, and the capability queries that three.js and maplibre-gl
 * probe in their constructors return stable, sensible values.
 *
 * Rendering produces no pixels — this is for exercising renderer
 * construction and GL call paths, not for asserting on output.
 */
/**
 * Create a fake WebGL2 context for `canvas`.
 *
 * - constants (gl.MAX_TEXTURE_SIZE, ...) resolve to named sentinel objects,
 *   stable per context, so gl.FRAMEBUFFER_COMPLETE ===
 *   gl.checkFramebufferStatus(fb) holds
 * - getParameter returns typed values for the probes three.js / maplibre-gl
 *   make, 2048 as a generic default
 * - create* calls return bare objects; everything else is a no-op
 */
export declare const createFakeWebGL2Context: (canvas: HTMLCanvasElement) => WebGL2RenderingContext;
/**
 * Install `globalThis.ImageBitmap` as an empty class when undefined.
 *
 * three/webgpu references the global `ImageBitmap` class unguarded during
 * texture upload (`texture.image instanceof ImageBitmap` in
 * TextureNode._getFlipYUniform, reached through the WebGL fallback backend),
 * and happy-dom does not implement it — a WebGPURenderer-on-WebGL-backend
 * test crashes on the first render without the stub. The stub makes the
 * instanceof check false for every real texture image
 * (HTMLImageElement/Canvas/Video/DataTexture), which is the correct outcome
 * for code that never uses ImageBitmap textures.
 *
 * Opt-in: stubbing a global constructor changes `instanceof` semantics, so
 * it is not part of initWebGL. No-op if ImageBitmap already exists.
 */
export declare const initImageBitmap: () => void;
/**
 * Install a minimal `globalThis.XRWebGLLayer` for three.js WebXR paths.
 *
 * The fake exposes the surface three.js reads off the XR layer: `framebuffer`
 * (null — no real framebuffer), fixed 256×256 dimensions, `ignoreDepthValues`
 * true, and `antialias` taken from the constructor attrs. No-op if
 * XRWebGLLayer already exists or is already installed.
 */
export declare const initFakeXR: () => void;
/**
 * Patch HTMLCanvasElement.prototype.getContext so 'webgl2'/'webgl' return a
 * fake WebGL2 context (the same object on repeated calls for a canvas).
 *
 * No-op if already installed.
 */
export declare const initWebGL: () => void;

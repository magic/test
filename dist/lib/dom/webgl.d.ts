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
 * Patch HTMLCanvasElement.prototype.getContext so 'webgl2'/'webgl' return a
 * fake WebGL2 context (the same object on repeated calls for a canvas).
 *
 * No-op if already installed.
 */
export declare const initWebGL: () => void;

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
import is from '@magic/types';
const paramName = (p) => {
    if (is.objectNative(p) && '__gl' in p && is.string(p.__gl)) {
        return p.__gl;
    }
    return String(p);
};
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
export const createFakeWebGL2Context = (canvas) => {
    // per-context map: sentinel identity is compared by renderer code
    const constants = new Map();
    const sentinel = (name) => {
        let s = constants.get(name);
        if (!s) {
            s = { __gl: name, toString: () => name };
            constants.set(name, s);
        }
        return s;
    };
    const getParameter = (p) => {
        const n = paramName(p);
        if (n === 'VERSION') {
            return 'WebGL 2.0 (FakeGL 1.0 test)';
        }
        if (n === 'VENDOR' || n === 'RENDERER') {
            return 'FakeGL';
        }
        if (n === 'SHADING_LANGUAGE_VERSION') {
            return 'WebGL Shader Language 1.00 (FakeGL 1.0 test)';
        }
        if (n === 'MAX_TEXTURE_SIZE') {
            return 4096;
        }
        if (n.endsWith('_BINDING') || n === 'FRAMEBUFFER_BINDING') {
            return sentinel(n);
        }
        return 2048;
    };
    const noOp = () => { };
    return new Proxy({}, {
        get(_t, prop) {
            if (prop === 'canvas') {
                return canvas;
            }
            if (!is.string(prop)) {
                return undefined;
            }
            // never thenable: awaiting a context must not hang
            if (prop === 'then') {
                return undefined;
            }
            if (/^[A-Z][A-Z0-9_]{2,}$/.test(prop)) {
                return sentinel(prop);
            }
            switch (prop) {
                case 'drawingBufferWidth':
                    return canvas.width;
                case 'drawingBufferHeight':
                    return canvas.height;
                case 'getParameter':
                    return getParameter;
                case 'getShaderParameter':
                    return () => true;
                case 'getProgramParameter':
                    return (_p, pname) => {
                        const n = paramName(pname);
                        if (n === 'INFO_LOG') {
                            return '';
                        }
                        if (n === 'ACTIVE_UNIFORMS' ||
                            n === 'ACTIVE_ATTRIBUTES' ||
                            n === 'ACTIVE_UNIFORM_BLOCKS' ||
                            n === 'TRANSFORM_FEEDBACK_VARYINGS' ||
                            n === 'ACTIVE_ATOMIC_COUNTER_BUFFERS') {
                            return 0;
                        }
                        return true;
                    };
                case 'getActiveUniform':
                case 'getActiveAttrib':
                    return () => ({ name: '', type: 0, size: 1 });
                case 'getUniformLocation':
                    return () => ({ __loc: true });
                case 'createFramebuffer':
                case 'createTexture':
                case 'createBuffer':
                case 'createRenderbuffer':
                case 'createVertexArray':
                case 'createQuery':
                case 'createSampler':
                case 'createProgram':
                case 'createShader':
                case 'createTransformFeedback':
                    return () => ({});
                case 'getAttribLocation':
                    return () => 0;
                case 'getShaderInfoLog':
                case 'getProgramInfoLog':
                    return () => '';
                case 'getShaderPrecisionFormat':
                    return () => ({ precision: 23, rangeMin: 127, rangeMax: 127 });
                case 'getExtension':
                    return () => null;
                case 'getSupportedExtensions':
                    return () => [];
                case 'getContextAttributes':
                    return () => ({ alpha: true });
                case 'checkFramebufferStatus':
                    return () => sentinel('FRAMEBUFFER_COMPLETE');
                case 'isContextLost':
                    return () => false;
                default:
                    return noOp;
            }
        },
        set() {
            return true;
        },
    });
};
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
export const initImageBitmap = () => {
    const g = globalThis;
    if (g.ImageBitmap !== undefined) {
        return;
    }
    g.ImageBitmap = class ImageBitmap {
    };
};
/**
 * Install a minimal `globalThis.XRWebGLLayer` for three.js WebXR paths.
 *
 * The fake exposes the surface three.js reads off the XR layer: `framebuffer`
 * (null — no real framebuffer), fixed 256×256 dimensions, `ignoreDepthValues`
 * true, and `antialias` taken from the constructor attrs. No-op if
 * XRWebGLLayer already exists or is already installed.
 */
export const initFakeXR = () => {
    const g = globalThis;
    if (g.XRWebGLLayer !== undefined) {
        return;
    }
    class FakeXRWebGLLayer {
        session;
        framebuffer;
        framebufferWidth = 256;
        framebufferHeight = 256;
        ignoreDepthValues = true;
        antialias;
        constructor(session, _gl, attrs) {
            this.session = session;
            this.framebuffer = null;
            this.framebufferWidth = 256;
            this.framebufferHeight = 256;
            this.ignoreDepthValues = true;
            this.antialias = !!attrs?.antialias;
        }
    }
    g.XRWebGLLayer = FakeXRWebGLLayer;
};
let installed = false;
/**
 * Patch HTMLCanvasElement.prototype.getContext so 'webgl2'/'webgl' return a
 * fake WebGL2 context (the same object on repeated calls for a canvas).
 *
 * No-op if already installed.
 */
export const initWebGL = () => {
    if (installed) {
        return;
    }
    installed = true;
    const proto = HTMLCanvasElement.prototype;
    const orig = proto.getContext;
    proto.getContext = function (type, attrs) {
        if (type === 'webgl2' || type === 'webgl') {
            if (!this.__fakeGL) {
                this.__fakeGL = createFakeWebGL2Context(this);
            }
            return this.__fakeGL;
        }
        return orig ? orig.call(this, (type ?? '2d'), attrs) : null;
    };
};
//# sourceMappingURL=webgl.js.map
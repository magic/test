import { createRequire } from 'node:module';
// The @napi-rs/canvas native binding is loaded lazily on first data-URL use
// (same pattern as ./canvas.ts): it is a ~85ms native-module load that every
// process paying for it (main, every worker, every loader thread) does not
// need unless a test actually decodes a PNG data URL through the Image
// polyfill.
let nativeLoadImage = null;
const getNativeLoadImage = () => {
    if (!nativeLoadImage) {
        const require = createRequire(import.meta.url);
        nativeLoadImage = require('@napi-rs/canvas/node-canvas.js').loadImage;
    }
    return nativeLoadImage;
};
export const parsePngDimensions = (dataUrl) => {
    try {
        const base64 = dataUrl.split(',')[1];
        if (!base64) {
            return { width: 1, height: 1 };
        }
        const binary = atob(base64.slice(0, 100));
        if (binary.length < 24) {
            return { width: 1, height: 1 };
        }
        const width = (binary.charCodeAt(16) << 24) |
            (binary.charCodeAt(17) << 16) |
            (binary.charCodeAt(18) << 8) |
            binary.charCodeAt(19);
        const height = (binary.charCodeAt(20) << 24) |
            (binary.charCodeAt(21) << 16) |
            (binary.charCodeAt(22) << 8) |
            binary.charCodeAt(23);
        return { width: width || 1, height: height || 1 };
    }
    catch {
        return { width: 1, height: 1 };
    }
};
const imagePolyfillCache = new WeakMap();
export const createImagePolyfill = (win) => {
    const cached = imagePolyfillCache.get(win);
    if (cached) {
        // installDomGlobals() re-runs on every initGlobals() call; the polyfill
        // must keep a STABLE identity per window or `instanceof Image` checks on
        // an Image created before a reinstall would see a different prototype.
        return cached;
    }
    const OriginalImage = win.Image;
    const HTMLImageElement = win.HTMLImageElement;
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    const PolyfilledImage = function () {
        const img = new OriginalImage();
        Object.setPrototypeOf(img, PolyfilledImage.prototype);
        return img;
    };
    PolyfilledImage.prototype = OriginalImage.prototype;
    PolyfilledImage.prototype.constructor = PolyfilledImage;
    Object.defineProperty(PolyfilledImage.prototype, '_nodeCanvasImage', {
        value: null,
        writable: true,
        configurable: true,
        enumerable: false,
    });
    Object.defineProperty(PolyfilledImage.prototype, 'onload', {
        value: null,
        writable: true,
        configurable: true,
        enumerable: false,
    });
    PolyfilledImage.prototype.addEventListener = function () { };
    PolyfilledImage.prototype.dispatchEvent = function () {
        return true;
    };
    Object.defineProperty(PolyfilledImage.prototype, 'src', {
        get() {
            if (srcDesc?.get) {
                return srcDesc.get.call(this);
            }
            return '';
        },
        set(value) {
            if (value && value.startsWith('data:image')) {
                const { width, height } = parsePngDimensions(value);
                if (srcDesc?.set) {
                    srcDesc.set.call(this, value);
                }
                Object.defineProperty(this, 'width', {
                    value: width,
                    writable: true,
                    configurable: true,
                    enumerable: true,
                });
                Object.defineProperty(this, 'height', {
                    value: height,
                    writable: true,
                    configurable: true,
                    enumerable: true,
                });
                Object.defineProperty(this, 'complete', {
                    value: true,
                    writable: true,
                    configurable: true,
                    enumerable: true,
                });
                const img = this;
                getNativeLoadImage()(value)
                    .then((nodeImg) => {
                    img._nodeCanvasImage = nodeImg;
                    if (img.onload) {
                        const event = new win.Event('load');
                        img.onload.call(img, event);
                    }
                    if (img.addEventListener) {
                        img.dispatchEvent(new win.Event('load'));
                    }
                })
                    .catch(() => {
                    if (img.onload) {
                        const event = new win.Event('load');
                        img.onload.call(img, event);
                    }
                    if (img.addEventListener) {
                        img.dispatchEvent(new win.Event('load'));
                    }
                });
            }
            else {
                if (srcDesc?.set) {
                    srcDesc.set.call(this, value);
                }
            }
        },
        configurable: true,
    });
    imagePolyfillCache.set(win, PolyfilledImage);
    return PolyfilledImage;
};
//# sourceMappingURL=image.js.map
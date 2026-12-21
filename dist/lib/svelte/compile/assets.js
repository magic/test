/**
 * Extensions whose module form is a url string (bundler semantics) — files
 * Node's ESM loader cannot import. Importing one as a value must become a
 * url-string binding (`const favicon = 'file:///…svg'`), not a module
 * load; importing one for side effects is dropped (like CSS).
 *
 * Deliberately excluded: `.wasm` (needs instantiation, not a url), `.json`
 * (the binding should be a parsed object, not a url string). Keep the list
 * conservative — failing loudly beats silently wrong bindings.
 */
const ASSET_EXTENSIONS = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp|tiff?|woff2?|ttf|otf|eot|mp3|ogg|wav|flac|m4a|mp4|webm|mov|avi|pdf)$/i;
export const isAssetFile = (filePath) => ASSET_EXTENSIONS.test(filePath);
//# sourceMappingURL=assets.js.map
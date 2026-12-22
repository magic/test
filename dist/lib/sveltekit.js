/* ---------------------------------------------------------------------------
 * SvelteKit request store mock
 *
 * When the tested project has @sveltejs/kit installed, every test function is
 * executed inside a mocked SvelteKit request store, so SvelteKit server
 * internals — sequence(), getEvent()/getRequestEvent(), getContext(), error(),
 * ... — work in plain unit tests that call server hooks directly with a
 * hand-crafted event.
 *
 * The stored event/state are placeholders: as soon as a test invokes a
 * SvelteKit handle, sequence() re-establishes the store with the event that
 * was actually passed in, for the duration of the handle chain.
 *
 * In non-SvelteKit projects the dynamic import of
 * '@sveltejs/kit/internal/server' fails and the wrapper is a no-op. The
 * import attempt is cached, so non-SvelteKit projects pay a single failed
 * resolution per process/thread.
 * -------------------------------------------------------------------------- */
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx, extraExtensions, ignoreCase) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        if (extraExtensions) {
            for (var extension in extraExtensions) {
                var suffix = path.slice(-extension.length);
                if (suffix === extension || ignoreCase && suffix.toLowerCase() === extension.toLowerCase()) {
                    var output = extraExtensions[extension];
                    return output === extension ? path : path.slice(0, -extension.length) + output;
                }
            }
        }
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import is from '@magic/types';
let kitReady = null;
const makeMockState = () => ({
    getClientAddress: () => '127.0.0.1',
    platform: null,
    error: false,
    rerouted_url: null,
    depth: 0,
    is_in_remote_function: false,
    is_in_remote_form_or_command: false,
    is_in_remote_query: false,
    is_in_remote_prerender: false,
    is_in_render: true,
    remote: {
        data: null,
        implicit: null,
        explicit: null,
        forms: null,
        requested: null,
        ignored: null,
        batches: null,
        live_iterators: null,
    },
});
const makeMockEvent = () => {
    const url = new URL('http://localhost/');
    return {
        request: new Request('http://localhost/'),
        url,
        params: {},
        locals: {},
        clientAddress: '127.0.0.1',
        getStack: () => 'magic-test mock event',
    };
};
// SvelteKit's event.js creates its AsyncLocalStorage instance in a microtask
// AFTER module evaluation, so the store does not work for async continuations
// right after the import resolves. Probe until an awaited call still sees the
// store (i.e. the ALS instance is live), waiting up to ~100ms.
const isStoreAsyncReady = async (kit) => {
    const probe = kit.with_request_store({ event: {}, state: {} }, async () => {
        await Promise.resolve();
        return kit.try_get_request_store?.();
    });
    const result = await probe;
    return result !== null && result !== undefined;
};
const loadKit = () => {
    if (!kitReady) {
        kitReady = (async () => {
            let mod;
            try {
                // indirect specifier: @sveltejs/kit is an optional peer of the tested
                // project, not a dependency of this package
                const specifier = '@sveltejs/kit/internal/server';
                mod = await import(__rewriteRelativeImportExtension(specifier));
            }
            catch {
                return null;
            }
            if (!mod || !is.function(mod.with_request_store)) {
                return null;
            }
            const kit = mod;
            for (let i = 0; i < 100; i++) {
                if (await isStoreAsyncReady(kit)) {
                    return kit;
                }
                await new Promise(resolve => setTimeout(resolve, 1));
            }
            // never probed ready — unusual runtime; return the module anyway so
            // synchronous-only usage can still work via the sync store
            return kit;
        })();
    }
    return kitReady;
};
/**
 * Run `fn` inside a mocked SvelteKit request store when @sveltejs/kit is
 * installed in the tested project. Otherwise run `fn` as-is.
 */
export const withSvelteKitStore = async (fn) => {
    const kit = await loadKit();
    if (!kit) {
        return fn();
    }
    return kit.with_request_store({ event: makeMockEvent(), state: makeMockState() }, fn);
};
//# sourceMappingURL=sveltekit.js.map
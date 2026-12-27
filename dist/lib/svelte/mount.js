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
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { initDOM, getDocument, getWindow, hasTrackedTimerGlobals } from '../../lib/dom/index.js';
import { findNearestPackageJson, resolveImportMapSpecifier, } from '../../lib/svelte/compile/resolveImportMap.js';
import { compileSvelteWithWrite } from './compile/index.js';
import { resolveComponentSpecifier } from './compile/resolveComponentSpecifier.js';
import { detectSvelteKitImports, needsSvelteKitContext } from './detect-sveltekit-imports.js';
import { createContext, runWithContext } from './shims/$app/state.js';
let svelteMount;
let svelteUnmount;
let svelteCreateRawSnippet = null;
let svelteTick;
// Internal client context API (push/pop/setContext) - used to synthesize a
// context-providing wrapper component for tests that pass a `context` option.
// Loaded from the same internal module that compiled components import
// (svelte/internal/client), so there is a single component_context stack.
let sveltePush = null;
let sveltePop = null;
let svelteSetContext = null;
let svelteInitialized = false;
// Track mounted component state to ensure proper cleanup per-test
let mountedComponent = null;
let mountedInternalUnmount = null;
let mountedTarget = null;
// Mutex to ensure only one Svelte component test runs at a time
// This prevents race conditions in Svelte's internal listeners Map
let svelteMutex = Promise.resolve();
const acquireMutex = async () => {
    let release;
    const released = new Promise(resolve => {
        release = resolve;
    });
    const current = svelteMutex;
    svelteMutex = released;
    await current;
    return release;
};
/**
 * Safely unmount the current component if one exists.
 * This ensures clean state before mounting a new component.
 * Called while holding the mutex, so uses internal unmount (doesn't release mutex).
 */
const safeUnmount = async () => {
    if (mountedInternalUnmount) {
        try {
            await mountedInternalUnmount();
        }
        catch {
            // Ignore unmount errors - component might already be unmounted
        }
        mountedInternalUnmount = null;
    }
    if (mountedTarget) {
        try {
            mountedTarget.remove();
        }
        catch {
            // Ignore remove errors
        }
        mountedTarget = null;
    }
    mountedComponent = null;
};
const initSvelte = async () => {
    if (svelteInitialized) {
        return;
    }
    initDOM();
    let svelte;
    // Use require to load svelte/src/index-client.js directly
    // This gives us the actual client-side mount function
    try {
        const sveltePath = path.join(process.cwd(), 'node_modules/svelte/src/index-client.js');
        const require = createRequire(import.meta.url);
        svelte = require(sveltePath);
        svelteMount = svelte.mount;
        svelteUnmount = svelte.unmount;
        svelteTick = svelte.tick;
        svelteCreateRawSnippet = svelte.createRawSnippet || null;
        // Same explicit-path require strategy as index-client.js above.
        // context.js is the module re-exported by svelte/internal/client
        // (push/pop/setContext), i.e. the exact instance compiled components use.
        const internalPath = path.join(process.cwd(), 'node_modules/svelte/src/internal/client/context.js');
        const internal = require(internalPath);
        sveltePush = internal.push;
        sveltePop = internal.pop;
        svelteSetContext = internal.setContext;
        svelteInitialized = true;
        return;
    }
    catch (e) {
        const err = is.error(e) ? e : new Error(String(e));
        throw new Error(`Failed to initialize Svelte: ${err.message}`, { cause: e });
    }
};
/**
 * Create a raw snippet for passing as children prop
 */
export const createSnippet = (renderFn) => {
    // Try to initialize synchronously - if it returns a promise, that's fine
    // because we'll await it in mount() anyway
    initSvelte();
    const render = is.str(renderFn) ? () => renderFn : renderFn;
    if (!svelteCreateRawSnippet) {
        throw new Error('Svelte not initialized. Make sure to call mount() first.');
    }
    return svelteCreateRawSnippet(() => ({ render }));
};
/**
 * Wait for Svelte to update the DOM after state changes
 */
export const tick = async () => {
    await initSvelte();
    if (!svelteTick) {
        throw new Error('Svelte not initialized');
    }
    // Wrap svelteTick in a try-catch to handle cases where Svelte's internal
    // state (listeners Map) might be corrupted due to parallel test execution
    try {
        await svelteTick();
    }
    catch (e) {
        // If tick fails due to Svelte internal errors (like corrupted listeners Map),
        // wait a bit and try again. This can happen when tests run in parallel
        // and Svelte's internal state gets corrupted.
        if (is.instance(e, Error) && e.message.includes('Cannot read properties')) {
            // Give Svelte a chance to recover
            await new Promise(resolve => setTimeout(resolve, 10));
            try {
                await svelteTick();
            }
            catch {
                // If it still fails, just log and continue
                log.warn('Svelte tick failed twice, continuing...');
            }
        }
        else {
            throw e;
        }
    }
};
/**
 * Synthesize a wrapper component that sets the given context entries
 * (setContext semantics) before rendering the target component.
 * The wrapper matches the shape of a Svelte-compiled wrapper component
 * (push -> setContext calls -> child render -> pop), so it behaves identically
 * to a .svelte wrapper in both standard and async component modes.
 */
const wrapWithContext = (Component, entries) => {
    if (!sveltePush || !sveltePop || !svelteSetContext) {
        throw new Error('Svelte not initialized');
    }
    const push = sveltePush;
    const pop = sveltePop;
    const setContext = svelteSetContext;
    return ($$anchor, $$props) => {
        push($$props, true);
        for (const [key, value] of entries) {
            setContext(key, value);
        }
        Component($$anchor, $$props);
        pop();
    };
};
export const mount = async (filePath, options = {}) => {
    // Acquire mutex to ensure only one Svelte component test runs at a time
    const releaseMutex = await acquireMutex();
    // Safety timeout - if mount takes more than 10 seconds, release the mutex
    // (prevents one hung mount deadlocking every other component test).
    // The timed-out mount is marked abandoned: its late completion must not
    // register itself as the live mount (a newer mount's safeUnmount would
    // unmount it mid-flight) and its unmount must run exactly once.
    let abandoned = false;
    const timeoutId = setTimeout(() => {
        abandoned = true;
        log.warn('Svelte mount timeout - releasing mutex');
        releaseMutex();
    }, 10000);
    try {
        const result = await mountWithMutex(filePath, options, () => {
            clearTimeout(timeoutId);
            releaseMutex();
        }, () => abandoned);
        clearTimeout(timeoutId);
        return result;
    }
    catch (e) {
        clearTimeout(timeoutId);
        releaseMutex();
        throw e;
    }
};
const mountWithMutex = async (filePath, options, releaseMutex, isAbandoned) => {
    const doc = getDocument();
    if (!doc) {
        throw new Error('Failed to initialize DOM. Is happy-dom installed?');
    }
    const win = getWindow();
    if (!win) {
        throw new Error('Failed to initialize window. Is happy-dom installed?');
    }
    // Ensure globals are set before Svelte initialization
    // Using type assertion to handle happy-dom types conflicting with global types
    const globals = {
        document: doc,
        window: win,
        self: win,
    };
    // Never clobber the tracked timer wrappers (initGlobals) with the raw
    // window methods — that would silently disable timer tracking for the
    // rest of the run (this ran on every main-thread component mount).
    if (!hasTrackedTimerGlobals()) {
        globals.setTimeout = win.setTimeout;
        globals.setInterval = win.setInterval;
        globals.clearTimeout = win.clearTimeout;
        globals.clearInterval = win.clearInterval;
    }
    Object.assign(globalThis, globals);
    await initSvelte();
    // Ensure any previously mounted component is properly unmounted before mounting a new one
    // This prevents issues with Svelte's internal state (listeners Map) getting corrupted
    // when tests run in parallel
    await safeUnmount();
    // Resolve #lib/ or other #-prefixed import map specifiers for component paths
    // e.g. component: '#lib/MyComponent.svelte' should resolve via the package.json imports
    let resolvedPath;
    if (filePath.startsWith('#')) {
        const pkgJsonPath = await findNearestPackageJson(filePath);
        const resolved = await resolveImportMapSpecifier(filePath, pkgJsonPath);
        if (resolved) {
            resolvedPath = resolved;
        }
        else {
            // Fall back to treating # as a literal path component if import map resolution fails
            resolvedPath = path.resolve(process.cwd(), filePath);
        }
    }
    else {
        resolvedPath = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
    }
    let exists = await fs.exists(resolvedPath);
    if (!exists &&
        !path.isAbsolute(filePath) &&
        !filePath.startsWith('.') &&
        !filePath.startsWith('#')) {
        /*
         * Bare package specifier (e.g. `component: 'svelte-easy-crop'` or
         * `'@scope/ui/Button'`): resolve through the package's svelte export
         * condition — the same resolver the collector uses for imports, so
         * packaged components mount the same way source components do
         * (.plans/COMPONENTS.md, P1 follow-up). Path-shaped specifiers that
         * simply do not exist keep their resolve() result, so the not-found
         * error still names what the user wrote.
         */
        const pkgPath = await resolveComponentSpecifier(filePath);
        if (pkgPath && (await fs.exists(pkgPath))) {
            resolvedPath = pkgPath;
            exists = true;
        }
    }
    if (!exists) {
        throw new Error(`Svelte component not found: ${resolvedPath}`);
    }
    // Create isolated context for this mount. The $app/* detection runs on the
    // compiled output (below) — raw .svelte source has its script under
    // `ast.instance`, so AST extraction on the source always missed the imports
    // and ctx.page was never populated (url/data/routeId/params props silently
    // ignored for every component).
    const ctx = createContext();
    const setupPageContext = () => {
        const props = options.props;
        const urlProp = props?.url;
        const urlStr = (is.string(urlProp) ? urlProp : undefined) || 'http://localhost/';
        const urlObj = new URL(urlStr);
        const routeIdProp = props?.routeId;
        const routeId = (is.string(routeIdProp) ? routeIdProp : undefined) || '';
        const paramsProp = props?.params;
        // $app/state's Page types params as Record<string, string> — a usage
        // contract on user props; the object-ness IS validated, the value claim
        // is the contract.
        const params = (is.objectNative(paramsProp) ? paramsProp : {});
        // Page.data is unknown — anything (or nothing) is fine, no claim needed.
        const dataProp = props?.data;
        const data = dataProp || {};
        ctx.page.set({
            url: urlObj,
            routeId,
            params,
            data,
            status: 200,
            error: null,
            form: undefined,
        });
    };
    return runWithContext(ctx, async () => {
        // Compile and write synchronously before importing
        const { css, js, importUrl } = await compileSvelteWithWrite(resolvedPath);
        // If component uses $app/* imports, set up the context stores (like
        // SvelteKit does) before the module is imported and first rendered.
        const detection = await detectSvelteKitImports(js);
        if (needsSvelteKitContext(detection)) {
            setupPageContext();
        }
        let mod;
        try {
            mod = await import(__rewriteRelativeImportExtension(importUrl));
        }
        catch (e) {
            const err = is.error(e) ? e : new Error(String(e));
            log.error('Failed to import compiled component:', resolvedPath, err.message);
            throw err;
        }
        const Component = mod.default;
        const target = document.createElement('div');
        const rawProps = options.props;
        if (rawProps !== undefined &&
            (!is.object(rawProps) || is.null(rawProps) || is.array(rawProps))) {
            throw new Error(`Props must be an object, got ${typeof rawProps}`);
        }
        const props = rawProps ?? {};
        const rawContext = options.context;
        const isContextFn = is.fn(rawContext);
        if (rawContext !== undefined &&
            !isContextFn &&
            (!is.object(rawContext) || is.null(rawContext) || is.array(rawContext))) {
            throw new Error(`Context must be an object or a function returning one, got ${typeof rawContext}`);
        }
        // Process props to convert snippet-like objects to actual Svelte 5 snippets
        const processProps = (propsToProcess) => {
            const processed = {};
            for (const [key, value] of Object.entries(propsToProcess)) {
                // Only convert plain objects with render: string or render: fn
                // Skip if already a proper Svelte 5 snippet (render is a function)
                if (is.object(value) && value !== null && !is.array(value)) {
                    if ('render' in value) {
                        const renderValue = value.render;
                        // If render is already a function, it's a proper snippet - pass through unchanged
                        if (is.fn(renderValue)) {
                            processed[key] = value;
                            continue;
                        }
                        // Otherwise, convert render: string to render: () => string
                        const renderFn = is.str(renderValue) ? () => renderValue : renderValue;
                        processed[key] = renderFn;
                        continue;
                    }
                }
                // Leave everything else as-is (strings, functions, numbers, etc.)
                processed[key] = value;
            }
            return processed;
        };
        const processedProps = svelteCreateRawSnippet ? processProps(props) : props;
        // Resolve the context after props are processed: a context function receives
        // the mount target and processed props (useful for context values that need
        // a reference to the DOM the component renders into).
        let contextEntries = null;
        if (rawContext) {
            const contextObj = is.fn(rawContext)
                ? rawContext({
                    target,
                    props: processedProps,
                })
                : rawContext;
            if (is.null(contextObj) || is.array(contextObj) || !is.object(contextObj)) {
                throw new Error(`Context must resolve to an object, got ${typeof contextObj}`);
            }
            // Reflect.ownKeys keeps symbol keys (Object.entries drops them), so
            // symbol-keyed contexts like svelte-maplibre's work as expected.
            contextEntries = Reflect.ownKeys(contextObj)
                .filter(key => Object.prototype.propertyIsEnumerable.call(contextObj, key))
                .map(key => [key, contextObj[key]]);
        }
        for (const key of Reflect.ownKeys(props)) {
            if (!is.string(key)) {
                throw new Error(`Prop keys must be strings, got ${typeof key}`);
            }
        }
        let component;
        try {
            if (!svelteMount) {
                throw new Error('Svelte not initialized');
            }
            const rootComponent = contextEntries && contextEntries.length > 0
                ? wrapWithContext(Component, contextEntries)
                : Component;
            component = svelteMount(rootComponent, {
                target,
                props: processedProps,
            });
        }
        catch (mountError) {
            if (is.instance(mountError, Error) &&
                mountError.message.includes('can only be used during component initialisation')) {
                throw new Error(`Lifecycle error in ${resolvedPath}: ${mountError.message}. Make sure lifecycle functions are called at the top level of the component script.`, { cause: mountError });
            }
            if (is.error(mountError) && mountError.message.includes('https://svelte.dev/')) {
                throw new Error(`[svelte] ${mountError.message} ${resolvedPath}`, { cause: mountError });
            }
            throw mountError;
        }
        // Wait for initial effects to run (e.g., $effect) before returning
        if (svelteTick) {
            await svelteTick();
        }
        // If wrapper exposed the inner component, use that as the component instance
        if (component && is.object(component) && '__inner' in component) {
            component = component.__inner;
        }
        let unmounted = false;
        const unmount = async () => {
            // One-shot: a timed-out (abandoned) mount can be unmounted both by the
            // next mount's safeUnmount and by its own late wrappedUnmount.
            if (unmounted) {
                return;
            }
            unmounted = true;
            // Only unmount if this is the currently mounted component (or this
            // mount was abandoned and completed late - it owns `component` either
            // way and must clean it up)
            if (!isAbandoned() && mountedComponent !== component) {
                return;
            }
            if (!svelteUnmount) {
                throw new Error('Svelte not initialized');
            }
            try {
                await runWithContext(ctx, async () => {
                    try {
                        await svelteUnmount(component, { outro: true });
                    }
                    catch (unmountError) {
                        // Ignore Svelte internal errors during unmount
                        // These can happen due to corrupted listeners Map state
                        // This is expected when safeUnmount cleans up after a previous test
                        if (is.instance(unmountError, Error) &&
                            unmountError.message.includes('Cannot read properties')) {
                            // Silently ignore - this is expected during cleanup
                        }
                        else {
                            throw unmountError;
                        }
                    }
                });
            }
            finally {
                // Clear mounted state only if this component is still the mounted one
                if (mountedComponent === component) {
                    mountedComponent = null;
                    mountedInternalUnmount = null;
                    if (mountedTarget === target) {
                        mountedTarget = null;
                    }
                }
            }
        };
        // Track this as the currently mounted component. An abandoned mount
        // (mutex released by the timeout while it was still in flight) must not
        // register: a newer mount may already be running, and safeUnmount from
        // yet another mount would unmount this one mid-flight.
        if (!isAbandoned()) {
            mountedComponent = component;
            mountedInternalUnmount = unmount;
            mountedTarget = target;
        }
        // Return wrapped unmount that releases the mutex after completion
        const wrappedUnmount = async () => {
            try {
                await unmount();
            }
            finally {
                releaseMutex();
            }
        };
        return { target, component, unmount: wrappedUnmount, css, ctx };
    });
};
//# sourceMappingURL=mount.js.map
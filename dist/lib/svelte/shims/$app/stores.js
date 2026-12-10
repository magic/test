// Shim for $app/stores
// Legacy store exports (deprecated, use $app/state instead)
// Provides stores as Svelte stores for backward compatibility.
//
// The stores forward to the CURRENT mount context (AsyncLocalStorage), so a
// component subscribed inside a mount tracks that mount's page/navigating —
// the previous implementation snapshotted the default context's value at
// module load, so mounted components never saw goto()/pushState updates.
import { writable } from 'svelte/store';
import { getContext, getDefaultContext } from './state.js';
const contextPageStore = {
    subscribe: run => (getContext() ?? getDefaultContext()).page.subscribe(run),
};
const contextNavigatingStore = {
    subscribe: run => (getContext() ?? getDefaultContext()).navigating.subscribe(run),
};
export const page = contextPageStore;
export const navigating = contextNavigatingStore;
export const updated = {
    subscribe: writable(false).subscribe,
    check: () => Promise.resolve(false),
};
//# sourceMappingURL=stores.js.map
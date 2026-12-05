// Shim for $app/stores
// Legacy store exports (deprecated, use $app/state instead)
// Provides stores as Svelte stores for backward compatibility.
//
// The stores forward to the CURRENT mount context (AsyncLocalStorage), so a
// component subscribed inside a mount tracks that mount's page/navigating —
// the previous implementation snapshotted the default context's value at
// module load, so mounted components never saw goto()/pushState updates.

import { writable, type Readable } from 'svelte/store'

import { getContext, getDefaultContext, type Navigation, type Page } from './state.js'

const contextPageStore: Readable<Page> = {
  subscribe: run => (getContext() ?? getDefaultContext()).page.subscribe(run),
}

const contextNavigatingStore: Readable<Navigation | null> = {
  subscribe: run => (getContext() ?? getDefaultContext()).navigating.subscribe(run),
}

export const page: Readable<Page> = contextPageStore
export const navigating: Readable<Navigation | null> = contextNavigatingStore

export const updated: Readable<boolean> & { check(): Promise<boolean> } = {
  subscribe: writable(false).subscribe,
  check: () => Promise.resolve(false),
}

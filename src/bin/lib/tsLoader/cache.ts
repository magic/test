/**
 * Per-process memo maps used by the tsLoader resolve/load hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 *
 * These are plain per-thread Maps (sync hooks cannot overlap, so no
 * pending-promise dedup is needed — a plain memo suffices). Each memo
 * remembers artifact URLs per source path; Node's module cache already
 * pins one evaluation per URL for the process lifetime, so a repeated
 * resolve of the same source can never load anything new.
 */

/** Memo: source path -> compiled .svelte import URL */
export const svelteCompileMemo = new Map<string, string>()

/** Memo: resolved path -> compiled .svelte.js import URL (rune files) */
export const svelteJsCompileMemo = new Map<string, string>()

/** Memo: remote URL -> local cached file URL */
export const remoteModuleCache = new Map<string, string>()

/** Cache: specifier -> query stub result (url + shortCircuit) */
export const queryStubCache = new Map<string, { url: string; shortCircuit: boolean }>()

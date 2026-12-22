import type { AliasEntry } from '../../../types.js'

/**
 * Wire format for AliasEntry[] across the bridge worker boundary.
 *
 * The bridge worker imports the user's vite config in its own thread and
 * normalizes `resolve.alias` there (normalizeAlias is pure), then posts the
 * result back. AliasEntry.find can be a RegExp — not structured-cloneable —
 * so regexes travel as { __regex: { source, flags } } and are rehydrated on
 * the main thread.
 */
export type SerializedAliasEntry = {
  find: string | { __regex: { source: string; flags: string } }
  replacement: string
}

export const serializeAliasEntries = (entries: AliasEntry[]): SerializedAliasEntry[] =>
  entries.map(entry => ({
    find: isRegex(entry.find)
      ? { __regex: { source: entry.find.source, flags: entry.find.flags } }
      : entry.find,
    replacement: entry.replacement,
  }))

export const rehydrateAliasEntries = (raw: SerializedAliasEntry[] | undefined): AliasEntry[] => {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.map(entry => ({
    find:
      entry.find && typeof entry.find === 'object' && '__regex' in entry.find
        ? new RegExp(entry.find.__regex.source, entry.find.__regex.flags)
        : String(entry.find),
    replacement: String(entry.replacement),
  }))
}

const isRegex = (value: unknown): value is RegExp => value instanceof RegExp

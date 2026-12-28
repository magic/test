import type { AliasEntry } from '../../../types.js'

import { loadViteAliases } from '../../../lib/svelte/viteConfig/loadViteAliases.js'
import { setProjectAliases } from './resolveSpecifier.js'

/**
 * Project aliases for the browser graph — the project vite config's
 * `resolve.alias`, so browser tests resolve specifiers exactly like the dev
 * server (workspace aliases, engine-host URL mappings, …) with no
 * MAGIC_TEST_BROWSER_ALIAS plumbing.
 *
 * The config is imported through the SAME stack the node-side loader uses
 * (loadViteAliases → normalizeAlias), with one addition: `MAGIC_TEST_RUN=1`
 * is set in THIS thread before the import, so a config can tell a test run
 * from `vite dev`/`vite build` and add test-only aliases (e.g. mapping
 * `three` to an engine host that only exists for tests). The marker is
 * thread-local — worker threads get their own copy of the environment — so
 * the node-side config imports (loader thread, bridge) never see it.
 *
 * Best-effort by contract: a broken or missing config yields [] (the alias
 * stack swallows import errors), and the runner turns that into "no project
 * aliases" — MAGIC_TEST_BROWSER_ALIAS remains the escape hatch either way.
 */
export const RUN_MARKER_ENV = 'MAGIC_TEST_RUN'

/**
 * Load `resolve.alias` from the vite config at `rootDir` and seed it into the
 * browser resolver. Returns the number of alias entries seeded.
 */
export const seedProjectAliases = async (rootDir: string): Promise<number> => {
  process.env[RUN_MARKER_ENV] = '1'
  const entries: AliasEntry[] = await loadViteAliases(rootDir)
  setProjectAliases(entries)
  return entries.length
}

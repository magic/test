import path from 'node:path'

/**
 * Micro: alias resolution cost, with and without a vite config (OPEN_ISSUES.md
 * §1, PERF.md §4.3 "alias-resolve.mjs: resolve-hook cost with/without vite
 * config fixtures (stat-storm quantification)").
 *
 * PERF.md §2.1 found the cache-HIT path of loadViteAliasesSync/resolveAlias
 * still walking config names + stats per call (6-8 syscalls per resolve).
 * This micro builds two fixture projects:
 *   noconfig — package.json only (no vite.config, no tsconfig)
 *   withcfg  — vite.config.js with an alias + tsconfig.json with paths
 * and measures resolveAliasSync per call in both, plus findConfigFileSync
 * (the stat-storm primitive) against each root.
 */
import fs from '@magic/fs'

import { benchSync, repoRoot, rmrf, useBenchCache } from './_util.mjs'

const cacheDir = useBenchCache('alias-resolve')

const mkProject = async (name, files) => {
  const root = path.join(cacheDir, name)
  await fs.mkdir(path.join(root, 'src'), { recursive: true })
  for (const [rel, content] of Object.entries(files)) {
    await fs.writeFile(path.join(root, rel), content)
  }
  return root
}

const noConfig = await mkProject('noconfig', {
  'package.json': '{"name":"fx-noconfig","version":"0.0.1","type":"module"}',
  'src/caller.ts': 'export {}\n',
})

const withConfig = await mkProject('withconfig', {
  'package.json': '{"name":"fx-withconfig","version":"0.0.1","type":"module"}',
  'vite.config.js': `export default {\n  resolve: {\n    alias: [\n      { find: '$fx', replacement: './src' },\n      { find: '@', replacement: './src' }\n    ]\n  }\n}\n`,
  'tsconfig.json': '{"compilerOptions":{"baseUrl":".","paths":{"#fx/*":["src/*"]}}}',
  'src/caller.ts': 'export {}\n',
})

const { resolveAliasSync, findConfigFileSync, warmSyncAliases } = await import(
  path.join(repoRoot, 'dist/bin/lib/sync/syncAliases.js')
)
const { VITE_CONFIG_NAMES } = await import(
  path.join(repoRoot, 'dist/lib/svelte/viteConfig/VITE_CONFIG_NAMES.js')
)

// Warm both projects' caches (bridge import of the vite config is one-time).
warmSyncAliases()

const callerNo = path.join(noConfig, 'src/caller.ts')
const callerCfg = path.join(withConfig, 'src/caller.ts')

benchSync('alias-resolve', 'noconfig-alias', () => resolveAliasSync('$fx/Thing', callerNo), {
  iters: 300,
  note: 'alias lookup, no config on disk: classify → early null',
})

benchSync('alias-resolve', 'withconfig-alias', () => resolveAliasSync('$fx/Thing', callerCfg), {
  iters: 300,
  note: 'alias lookup WITH vite config: cache-validation stats per call',
})

benchSync(
  'alias-resolve',
  'findConfig-noconfig',
  () => findConfigFileSync(noConfig, VITE_CONFIG_NAMES),
  {
    iters: 300,
    note: 'config-name existence probes, no config (the stat storm floor)',
  },
)

benchSync(
  'alias-resolve',
  'findConfig-withconfig',
  () => findConfigFileSync(withConfig, VITE_CONFIG_NAMES),
  {
    iters: 300,
    note: 'config-name existence probes, config present',
  },
)

await rmrf(cacheDir)

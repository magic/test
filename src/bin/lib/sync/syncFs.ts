import fs from 'node:fs'

/**
 * Synchronous fs helpers for the registerHooks() loader.
 *
 * The synchronous hooks (module.registerHooks) run in the importing thread
 * and must not return promises — every fs probe they make has to be a
 * node:fs *Sync call. These wrappers keep the hooks free of try/catch
 * noise and mirror the semantics of the async @magic/fs calls they replace
 * (stat-based existence, symlink-following, atomic writes).
 */

/** stat-based existence (directories included, symlinks followed) — matches @magic/fs fs.exists. */
export const fileExists = (target: string): boolean => {
  try {
    fs.statSync(target)
    return true
  } catch {
    return false
  }
}

export const isDirectory = (target: string): boolean => {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

export const readText = (target: string): string => fs.readFileSync(target, 'utf-8')

export const statOrNull = (target: string): fs.Stats | null => {
  try {
    return fs.statSync(target)
  } catch {
    return null
  }
}

export const mkdirpSync = (target: string): void => {
  fs.mkdirSync(target, { recursive: true })
}

/**
 * Atomic write: temp file + rename — the sync twin of writeAtomic in
 * lib/caches/persistentCache.ts (same on-disk contract, same cache files).
 */
export const writeTextAtomic = (target: string, content: string): void => {
  const tmp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  fs.writeFileSync(tmp, content)
  try {
    fs.renameSync(tmp, target)
  } catch (e) {
    try {
      fs.unlinkSync(tmp)
    } catch {
      // temp cleanup is best-effort
    }
    throw e
  }
}

/** Best-effort removal (ENOENT is fine). */
export const removeIfExists = (target: string): void => {
  try {
    fs.rmSync(target, { force: true })
  } catch {
    // best-effort
  }
}

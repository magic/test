// Tracks who is awaiting which shared compile promise. A watchdog interval (only
// active when MAGIC_TEST_DDL is set) runs while holds exist but writes
// NOTHING: the old [DDL-hb] heartbeat and [DDL-waiting] pending-wait dump were
// removed (test/lib/svelte/compile/ddl.ts pins the silence — a watchdog that
// logs on its own interval pollutes the very captures the DDL tests use).
// Hold/release tracking stays for diagnostics; the interval just keeps the
// process informed that DDL bookkeeping is live.
const g = globalThis as typeof globalThis & { __DDL?: { map: Map<string, string[]> } }

export const ddl = (msg: string): void => {
  if (process.env.MAGIC_TEST_DDL) {
    ;(process as unknown as { _rawDebug(m: string): void })._rawDebug(`[DDL] ${msg}`)
  }
}

export const ddlHold = (key: string, waiter: string): void => {
  if (!process.env.MAGIC_TEST_DDL) {
    return
  }
  g.__DDL ??= { map: new Map() }
  const list = g.__DDL.map.get(key) ?? []
  list.push(waiter)
  g.__DDL.map.set(key, list)
}

export const ddlRelease = (key: string, waiter: string): void => {
  if (!process.env.MAGIC_TEST_DDL) {
    return
  }
  const list = g.__DDL?.map.get(key)
  if (!list) {
    return
  }
  const i = list.indexOf(waiter)
  if (i >= 0) {
    list.splice(i, 1)
  }
  if (list.length === 0) {
    g.__DDL!.map.delete(key)
  }
}

let watchdogStarted = false
let watchdogInterval: ReturnType<typeof setInterval> | null = null

const startWatchdog = (): void => {
  if (watchdogStarted) {
    return
  }
  watchdogStarted = true
  const interval = setInterval(() => {
    // Silent by design: no [DDL-hb] heartbeat, no [DDL-waiting] dump.
  }, 1000)
  // Debug aid only: never let the watchdog itself keep the process alive. A
  // real deadlock is kept alive by its own handles (worker/timer/socket), so
  // the unref'd interval still fires while the process is pinned.
  interval.unref()
  watchdogInterval = interval
}

const clearWatchdog = (): void => {
  if (watchdogInterval) {
    clearInterval(watchdogInterval)
    watchdogInterval = null
  }
  watchdogStarted = false
}

export const ddlInitWatchdog = (): void => {
  if (process.env.MAGIC_TEST_DDL) {
    startWatchdog()
  }
}

export const ddlClearWatchdog = (): void => {
  if (process.env.MAGIC_TEST_DDL) {
    clearWatchdog()
  }
}

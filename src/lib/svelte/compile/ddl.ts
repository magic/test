// Tracks who is awaiting which shared compile promise, for deadlock diagnosis
// when MAGIC_TEST_DDL is set. The old silent watchdog interval was removed: it
// wrote nothing and only "kept the process informed" — dead weight. Hold/
// release tracking stays; the __DDL map is inspectable during a hang and the
// isolation snapshot skips it (run/lib/isolation/skipProps.ts).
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

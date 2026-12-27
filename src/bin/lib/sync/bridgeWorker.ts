import type { MessagePort } from 'node:worker_threads'
import type { BridgeRequest } from './bridge.js'

import { workerData } from 'node:worker_threads'

import is from '@magic/types'

import { materializeRemoteModule, fetchRemoteModule } from '../../../lib/remote/remoteModules.js'
import { compileSvelteJs } from '../../../lib/svelte/compile/compileSvelteJs.js'
import { compileSvelteWithWrite } from '../../../lib/svelte/compile/compileSvelteWithWrite.js'
import { normalizeAlias } from '../../../lib/svelte/viteConfig/normalizeAlias.js'
import { serializeAliasEntries } from './aliasSerial.js'

/**
 * Bridge worker: hosts the ASYNC half of the loader pipeline for the
 * synchronous registerHooks() loader (see ./bridge.ts).
 *
 * This thread runs the EXISTING async modules unchanged — the vite config
 * import, the remote module materialization, the full svelte compile stack
 * with its persistent cache, manifest recording and island checks. It
 * deliberately registers NO module hooks of its own:
 *
 *   - parity: the old loader thread had no hooks either (module.register()
 *     hooks apply to the registering thread only), so a vite config or
 *     compile-pipeline import behaves exactly as before;
 *   - no recursion: the sync hooks on the main thread route their async
 *     work HERE; if this thread resolved through the same hooks, an alias
 *     lookup during a config import would call back into the bridge.
 *
 * Protocol: one task per message; respond with { id, ...result } or
 * { id, error }, THEN store the task id into the shared signal slot and
 * notify — the main thread only wakes after the response is queued.
 */

const { port, sab } = workerData as { port: MessagePort; sab: SharedArrayBuffer }
const signal = new Int32Array(sab)

port.on('message', async (msg: BridgeRequest) => {
  let response: Record<string, unknown>
  // The wire can carry any tag; capture it before the switch (exhaustive at
  // the type level) so the default arm can still report an unknown task.
  const taskType: string = msg.type
  try {
    switch (msg.type) {
      case 'aliases': {
        // Mirror loadViteAliases: import the config (cache-busted URL), take
        // the default export, normalize resolve.alias against the config dir.
        // A broken config resolves to [] on the async side (caught there);
        // here the error travels back and the caller decides to retry.
        const configUrl = msg.configUrl
        const configDir = msg.configDir
        const mod = (await import(configUrl)) as { default?: unknown }
        const config = (mod.default ?? mod) as { resolve?: { alias?: unknown } }
        response = {
          aliases: serializeAliasEntries(normalizeAlias(config.resolve?.alias, configDir)),
        }
        break
      }
      case 'remote': {
        response = { localUrl: await materializeRemoteModule(msg.url) }
        break
      }
      case 'remoteSource': {
        response = { source: await fetchRemoteModule(msg.url) }
        break
      }
      case 'compileSvelte': {
        // The full pipeline: persistent-cache hit (hash-validated, island
        // checked) or fresh compile + atomic artifact write + manifest
        // record + css sidecar — exactly compileSvelteWithWrite.
        const result = await compileSvelteWithWrite(msg.filePath)
        response = { importUrl: result.importUrl }
        break
      }
      case 'compileSvelteJs': {
        response = {
          importUrl: await compileSvelteJs(msg.filePath, msg.source),
        }
        break
      }
      default:
        throw new Error(`unknown bridge task: ${taskType}`)
    }
  } catch (e) {
    response = { error: is.error(e) ? e.message : String(e) }
  }
  port.postMessage({ id: msg.id, ...response })
  Atomics.store(signal, 0, msg.id)
  Atomics.notify(signal, 0)
})

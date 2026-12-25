import type { Test } from '#src/types.js'

import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'

import fs from '@magic/fs'

/**
 * The .d.ts type-check worker's message handler: success and error shapes.
 * The worker module registers its parentPort handler on import, so the test
 * spawns a tiny worker file that imports it; posted messages buffer on the
 * port until the handler is live.
 */

const WORKER_MODULE = pathToFileURL(
  path.join(process.cwd(), 'dist/lib/dts/typeCheckWorker.js'),
).href

const runWorkerCheck = async (message: {
  id: number
  file: string
  root: string
}): Promise<Record<string, unknown>> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-dtsworker-'))
  const workerFile = path.join(dir, 'worker.mjs')
  await fs.writeFile(workerFile, `import ${JSON.stringify(WORKER_MODULE)}\n`)
  const worker = new Worker(workerFile)
  return await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      worker.terminate()
      reject(new Error('worker check timed out'))
    }, 60000)
    worker.once('error', reject)
    worker.once('message', msg => {
      clearTimeout(timeout)
      worker.terminate()
      resolve(msg as Record<string, unknown>)
    })
    worker.once('exit', code => {
      clearTimeout(timeout)
      if (code !== 0) {
        reject(new Error('worker exited with ' + code))
      }
    })
    worker.postMessage(message)
  })
}

export default [
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-dtsworker-'))
      try {
        const file = path.join(dir, 'types.d.ts')
        await fs.writeFile(file, 'export declare const answer: number;\n')
        const msg = await runWorkerCheck({ id: 7, file, root: dir })
        return [msg.id, msg.ok, typeof msg.result]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v[0] === 7 && v[1] === true && v[2] === 'object',
    info: 'the worker answers a valid .d.ts check with the result payload',
  },
  {
    fn: async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'magic-dtsworker-'))
      try {
        const msg = await runWorkerCheck({ id: 8, file: path.join(dir, 'ghost.d.ts'), root: dir })
        return [msg.id, msg.ok, typeof (msg.error as { message?: string })?.message]
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    expect: (v: unknown[]) => v[0] === 8 && v[1] === false && v[2] === 'string',
    info: 'a failing check comes back as ok:false with the error parts (structured-clone safe)',
  },
] satisfies Test[]

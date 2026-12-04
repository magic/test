import type { TestCase } from '#src/types.js'

import { Worker } from 'node:worker_threads'

export default [
  {
    fn: async () => {
      const worker = new Worker(new URL('./.fixtures/workerScript.mjs', import.meta.url))
      return new Promise<number>(resolve => worker.on('exit', code => resolve(code)))
    },
    expect: 0,
    info: 'spawns a worker and waits for a clean exit (code 0)',
  },
] satisfies TestCase[]

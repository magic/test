import { Worker } from 'node:worker_threads'

export default [
  {
    fn: async () => {
      const worker = new Worker(new URL('./.fixtures/workerScript.mjs', import.meta.url))
      await new Promise<void>(resolve => worker.on('exit', resolve))
      return true
    },
    info: 'spawns a worker and waits for exit',
  },
]

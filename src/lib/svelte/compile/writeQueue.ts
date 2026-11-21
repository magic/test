import path from 'node:path'

import fs from '@magic/fs'

import { writeAtomic } from '../../caches/persistentCache.js'

// Batched write queue with eager flush support

interface WriteRequest {
  path: string
  content: string
}

export class WriteQueue {
  private pendingWrites = new Map<string, WriteRequest>()
  private flushPromise: Promise<void> | null = null
  private readonly batchSize: number
  private readonly flushInterval: number
  private lastFlush = Date.now()

  constructor(batchSize = 50, flushIntervalMs = 10) {
    this.batchSize = batchSize
    this.flushInterval = flushIntervalMs
  }

  async write(filePath: string, content: string): Promise<string> {
    // Add to pending batch
    this.pendingWrites.set(filePath, { path: filePath, content })

    // Flush if batch is full or enough time has passed
    const shouldFlush =
      this.pendingWrites.size >= this.batchSize || Date.now() - this.lastFlush >= this.flushInterval

    if (shouldFlush) {
      await this.flush()
    }

    return filePath
  }

  /**
   * Eagerly flush writes for a specific file path.
   * Call this before returning import URLs to ensure file exists.
   * If a concurrent batch flush() already consumed the pending entry, we
   * must wait for it to finish — otherwise the file (and its parent
   * directory) may not exist yet when the caller proceeds (the .map
   * sidecar write and the import of the returned URL both rely on the
   * file being on disk). Cold-cache races on a freshly mkdir'ed directory
   * surfaced this as transient ENOENTs that dropped whole test files.
   */
  async flushPath(filePath: string): Promise<void> {
    if (!this.pendingWrites.has(filePath) && this.flushPromise) {
      await this.flushPromise
    }
    const request = this.pendingWrites.get(filePath)
    if (request) {
      this.pendingWrites.delete(filePath)
      await fs.mkdir(path.dirname(request.path), { recursive: true })
      await writeAtomic(request.path, request.content)
    }
  }

  /**
   * Flush all pending writes to disk in parallel
   */
  async flush(): Promise<void> {
    if (this.pendingWrites.size === 0) {
      return
    }

    // If already flushing, wait for it
    if (this.flushPromise) {
      await this.flushPromise
      return
    }

    this.flushPromise = (async () => {
      const writes = [...this.pendingWrites.values()]
      this.pendingWrites.clear()
      this.lastFlush = Date.now()

      // Write all files in parallel (atomic renames — readers never see
      // partial files)
      await Promise.all(
        writes.map(async w => {
          await fs.mkdir(path.dirname(w.path), { recursive: true })
          await writeAtomic(w.path, w.content)
        }),
      )

      this.flushPromise = null
    })()

    await this.flushPromise
  }

  get pendingCount(): number {
    return this.pendingWrites.size
  }
}

// Singleton instance
export const writeQueue = new WriteQueue()

type PromiseResult<T> = {
  status: 'fulfilled' | 'rejected'
  value?: T
  reason?: unknown
}
export declare const limitedPromiseAllSettled: <T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
) => Promise<PromiseResult<R>[]>
export {}

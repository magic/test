import type { ContextOption, TestFnInput } from '../../types.js'
/**
 * Execute a single test function with proper isolation
 */
export declare const executeTest: (
  fn: TestFnInput | undefined,
  _key: string,
  componentFile?: string,
  componentProps?: Record<string, unknown>,
  componentContext?: ContextOption,
) => Promise<unknown>

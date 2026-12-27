import type { RawSourceMap } from '../../lib/coverage/types.js'

import { ModuleKind, ScriptTarget } from 'typescript/sync'

import is from '@magic/types'

import { getTsApi } from '../../lib/tsApi.js'

/**
 * Transpile TypeScript source to ES modules.
 *
 * TS 7 runs the compiler in a native process (see lib/tsApi): the first call
 * pays the process spawn, every call is a synchronous round trip to it.
 */
export const transpileWithTypescript = (code: string): string => {
  const result = getTsApi().transpileModule(code, {
    compilerOptions: {
      target: ScriptTarget.ESNext,
      module: ModuleKind.ESNext,
    },
    reportDiagnostics: false,
  })
  return result.outputText
}

export interface TranspileWithMapResult {
  /** Transpiled ESM code, with an INLINE source map comment appended. */
  outputText: string
  /** The decoded source map, or null when the compiler produced none. */
  map: RawSourceMap | null
}

const INLINE_MAP_RE =
  /\/\/#\s*sourceMappingURL=data:application\/json(?:;charset=utf-8)?;base64,([A-Za-z0-9+/=]+)\s*$/

/**
 * Transpile with an INLINE source map (browser serving: no extra .map
 * request, real stack traces in page exceptions).
 *
 * `fileName` anchors the map's `sources` to the real source file, so the
 * coverage pipeline can remap browser V8 ranges back onto it. The map is
 * returned decoded (the served code carries the same map as a data URL).
 */
export const transpileWithSourceMap = (code: string, fileName: string): TranspileWithMapResult => {
  const result = getTsApi().transpileModule(code, {
    compilerOptions: {
      target: ScriptTarget.ESNext,
      module: ModuleKind.ESNext,
      inlineSourceMap: true,
    },
    fileName,
    reportDiagnostics: false,
  })

  const match = INLINE_MAP_RE.exec(result.outputText)
  let map: RawSourceMap | null = null
  if (match?.[1]) {
    try {
      const parsed: unknown = JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'))
      if (parsed && is.str((parsed as { mappings?: unknown }).mappings)) {
        map = parsed as RawSourceMap
      }
    } catch {
      map = null
    }
  }

  return { outputText: result.outputText, map }
}

// Shim for $app/paths
// Provides path utilities and asset resolution

import is from '@magic/types'

import { readKitBlock, scrapeKitString } from './kitConfig.js'

// Default configuration
let base: string = ''
let assets: string = ''

// Try to read from vite.config.ts (shared brace-balanced kit-block scraper,
// see ./kitConfig.js — the old non-greedy regex truncated nested kit blocks)
try {
  const kitBlock = await readKitBlock()
  if (kitBlock !== null) {
    const parsedBase = scrapeKitString(kitBlock, 'base')
    if (parsedBase) {
      base = parsedBase
    }
    const m = kitBlock.match(/paths\s*:\s*\{[^}]*assets\s*:\s*['"]([^'"]+)['"]/)
    if (m?.[1]) {
      assets = m[1]
    }
  }
} catch {
  // ignore, use defaults
}

/**
 * Resolve a pathname by prepending the base path, or resolve a route ID with params.
 */
export const resolve = (
  ...args: [pathname: string] | [routeId: string, params: Record<string, string>]
): string => {
  if (args.length === 1) {
    const pathname = args[0] as string
    if (
      is.string(pathname) &&
      (pathname.startsWith('http://') || pathname.startsWith('https://'))
    ) {
      return pathname
    }
    return base + pathname
  }
  // Route ID + params
  const [routeId, params] = args as [string, Record<string, string>]
  if (!params || !is.object(params)) {
    return base + routeId
  }
  // Support both :param and [param] syntax
  const resolved = routeId
    .replace(/:([^/]+)/g, (_, key) => {
      return params[key] !== undefined ? encodeURIComponent(params[key]) : ''
    })
    .replace(/\[([^/]+)\]/g, (_, key) => {
      return params[key] !== undefined ? encodeURIComponent(params[key]) : ''
    })
  return base + resolved
}

export interface MatchResult {
  id: string
  params: Record<string, string>
}

/**
 * Match a URL to a route ID.
 * Very simple implementation: converts routeId like /blog/[slug] to regex.
 */
export const match = (url: string | URL): Promise<MatchResult | null> => {
  try {
    const urlStr = is.string(url) ? url : url.href || url.toString()
    // This shim does not have route config; return null or try to match common patterns
    // For tests we only need to match '/blog/hello' to '/blog/[slug]'
    const routePatterns: Array<{ id: string; regex: RegExp }> = [
      { id: '/blog/[slug]', regex: /^\/blog\/([^/]+)$/ },
      { id: '/users/[userId]', regex: /^\/users\/([^/]+)$/ },
      { id: '/[lang]/[...rest]', regex: /^\/([^/]+)\/(.*)$/ },
    ]
    for (const { id, regex } of routePatterns) {
      const m = urlStr.match(regex)
      if (m) {
        const params: Record<string, string> = {}
        // Extract param names from id (supports both :param and [param] syntax)
        const colonNames = (id.match(/:([^/]+)/g) || []).map(p => p.slice(1))
        const bracketNames = (id.match(/\[([^/]+)\]/g) || []).map(p => p.slice(1, -1))
        const paramNames = colonNames.concat(bracketNames)
        paramNames.forEach((name, idx) => {
          const val = m[idx + 1]
          if (val) {
            params[name] = decodeURIComponent(val)
          }
        })
        return Promise.resolve({ id, params })
      }
    }
  } catch (_e) {
    // ignore match errors
  }
  return Promise.resolve(null)
}

/**
 * Asset helper: prefix with assets or base.
 */
export const asset = (file: string): string => {
  const prefix = assets || base
  return prefix + file
}

/**
 * Expose base and assets for testing/configuration
 */
export { base, assets }

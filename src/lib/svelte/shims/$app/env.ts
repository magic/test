// Shim for $app/environment
// Reads config from vite.config.ts if available, otherwise uses defaults

import { readKitBlock, scrapeKitString, scrapeKitValue } from './kitConfig.js'

interface ViteKitConfig {
  dev?: boolean
  building?: boolean
  version?: string
}

const boolOf = (val: string | undefined): boolean | undefined => {
  if (val === 'true') {
    return true
  }
  if (val === 'false') {
    return false
  }
  return undefined
}

const getViteConfig = async (): Promise<ViteKitConfig> => {
  const kitBlock = await readKitBlock()
  if (kitBlock === null) {
    return {}
  }
  return {
    dev: boolOf(scrapeKitValue(kitBlock, 'dev')),
    building: boolOf(scrapeKitValue(kitBlock, 'building')),
    version: scrapeKitString(kitBlock, 'version'),
  }
}

const cfg = await getViteConfig()

export const browser: boolean = true
export const dev: boolean = cfg.dev !== undefined ? !!cfg.dev : true
export const prod: boolean = !dev
export const building: boolean = cfg.building !== undefined ? !!cfg.building : false
export const version: string = cfg.version || ''

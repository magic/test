// Shim for $app/environment
// Reads config from vite.config.ts if available, otherwise uses defaults
import { readKitBlock, scrapeKitString, scrapeKitValue } from './kitConfig.js';
const boolOf = (val) => {
    if (val === 'true') {
        return true;
    }
    if (val === 'false') {
        return false;
    }
    return undefined;
};
const getViteConfig = async () => {
    const kitBlock = await readKitBlock();
    if (kitBlock === null) {
        return {};
    }
    return {
        dev: boolOf(scrapeKitValue(kitBlock, 'dev')),
        building: boolOf(scrapeKitValue(kitBlock, 'building')),
        version: scrapeKitString(kitBlock, 'version'),
    };
};
const cfg = await getViteConfig();
export const browser = true;
export const dev = cfg.dev !== undefined ? !!cfg.dev : true;
export const prod = !dev;
export const building = cfg.building !== undefined ? !!cfg.building : false;
export const version = cfg.version || '';
//# sourceMappingURL=env.js.map
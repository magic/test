import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from '@magic/fs';
import log from '@magic/log';
import is from '@magic/types';
import { CACHE_DIR, getCwd } from '../../constants.js';
import { get as httpGet } from '../http.js';
// Bound remote module fetches with a hard timeout. A half-dead remote build
// server (accepts TCP, never responds) would otherwise hang the fetch
// forever — in a worker that never posts or exits, which stalls the whole
// run (see .plans/FIX_HANG.md, B3).
//
// MUST go through node:http/https (lib/http.ts), NOT the global fetch:
// after initGlobals() installs the happy-dom window, the global fetch and
// AbortController are happy-dom's, and its signal handling cannot cancel a
// pending request to a non-responding server — abort() fires, the request
// just keeps hanging. node:http gives us a real socket-level timeout.
const REMOTE_TIMEOUT_MS = parseInt(process.env.MAGIC_TEST_REMOTE_TIMEOUT_MS || '30000', 10);
export const fetchRemoteModule = async (url) => {
    try {
        const source = await httpGet(url, { timeout: REMOTE_TIMEOUT_MS });
        if (is.str(source)) {
            return source;
        }
        throw new Error(`Remote module ${url} did not return text (got ${typeof source})`);
    }
    catch (e) {
        const msg = is.instance(e, Error) ? e.message : String(e);
        if (msg.startsWith('Request timeout')) {
            throw new Error(`Timed out fetching remote module ${url} after ${REMOTE_TIMEOUT_MS} ms`, {
                cause: e,
            });
        }
        throw e;
    }
};
// Remote builds use relative specifiers ("./three.core.js"). Once the module
// is served from a local cache file those relatives would resolve against
// the cache dir, so rewrite them to absolute remote URLs. The resolve hook
// then materializes the absolute URLs as local files in turn.
const rewriteRemoteSource = (source, base) => {
    const toAbsolute = (rel) => new URL(rel, base).href;
    return source.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.\.{0,1}\/[^'"]*)\2/g, (_m, pre, quote, rel) => pre + quote + toAbsolute(rel) + quote);
};
const remoteModuleCache = new Map();
// Node cannot load remote URLs directly in every context, and V8 coverage
// records the module URL — c8 crashes when normalizing non-file URLs. Fetch
// each remote URL once, cache the source under CACHE_DIR/remote, and serve
// the local file URL instead.
export const materializeRemoteModule = async (remoteUrl) => {
    let pending = remoteModuleCache.get(remoteUrl);
    if (!pending) {
        pending = (async () => {
            const hash = crypto.createHash('sha1').update(remoteUrl).digest('hex');
            const dest = path.join(getCwd(), CACHE_DIR, 'remote', `${hash}.mjs`);
            try {
                const source = await fetchRemoteModule(remoteUrl);
                await fs.mkdirp(path.dirname(dest));
                try {
                    await fs.access(dest);
                }
                catch {
                    await fs.writeFile(dest, rewriteRemoteSource(source, remoteUrl));
                }
            }
            catch (e) {
                // The remote build server can be down (e.g. a local dev engine). Fall
                // back to the last materialized copy so imports still resolve instead
                // of failing the whole module graph.
                try {
                    await fs.access(dest);
                    log.warn(`Remote module ${remoteUrl} unreachable (${is.instance(e, Error) ? e.message : e}); ` +
                        'using cached copy');
                }
                catch {
                    throw e;
                }
            }
            return pathToFileURL(dest).href;
        })();
        remoteModuleCache.set(remoteUrl, pending);
        pending.catch(() => remoteModuleCache.delete(remoteUrl));
    }
    return pending;
};
//# sourceMappingURL=remoteModules.js.map
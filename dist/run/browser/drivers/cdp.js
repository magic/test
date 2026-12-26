import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const DEFAULT_FLAGS = ['--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage'];
/** Launch a headless Chromium-family browser and expose CDP pages. */
export const createCdpDriver = (options = {}) => {
    let proc = null;
    let ws = null;
    let nextId = 0;
    const pending = new Map();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-test-browser-'));
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            reject(new Error('CDP websocket is not open'));
            return;
        }
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const launch = async () => {
        if (!options.executable) {
            throw new Error('CdpDriver: an executable path is required (resolveBrowser first)');
        }
        const args = [
            '--remote-debugging-port=0',
            ...(options.headed ? [] : ['--headless=new']),
            ...DEFAULT_FLAGS,
            ...(options.args || []),
            `--user-data-dir=${tmpDir}`,
            'about:blank',
        ];
        proc = spawn(options.executable, args, { stdio: 'ignore' });
        // Wait for the OS-assigned debugging port.
        const portFile = path.join(tmpDir, 'DevToolsActivePort');
        let port = '';
        for (let i = 0; i < 100; i++) {
            if (fs.existsSync(portFile)) {
                const first = fs.readFileSync(portFile, 'utf8').trim().split('\n')[0];
                if (first) {
                    port = first;
                    break;
                }
            }
            await new Promise(r => setTimeout(r, 100));
        }
        if (!port) {
            throw new Error(`CdpDriver: browser did not open a debugging port (${options.executable})`);
        }
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        const { webSocketDebuggerUrl } = (await res.json());
        ws = new WebSocket(webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', () => resolve(), { once: true });
            ws.addEventListener('error', () => reject(new Error('CdpDriver: websocket failed')), {
                once: true,
            });
        });
        ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(String(ev.data));
            if (msg.id !== undefined && pending.has(msg.id)) {
                const { resolve, reject } = pending.get(msg.id);
                pending.delete(msg.id);
                if (msg.error) {
                    reject(new Error(msg.error.message));
                }
                else {
                    resolve((msg.result || {}));
                }
            }
            // Events (console/exception/log) are surfaced per-page via onEvent.
            if (msg.method && eventBus) {
                eventBus(msg);
            }
        });
    };
    // A single event sink is enough for the first cut (one active page at a time).
    let eventBus = null;
    const newPage = async (url) => {
        if (!ws) {
            throw new Error('CdpDriver: launch() before newPage()');
        }
        const created = await send('Target.createTarget', { url });
        const targetId = created.targetId;
        const attached = await send('Target.attachToTarget', { targetId, flatten: true });
        const sessionId = attached.sessionId;
        const listeners = [];
        eventBus = msg => {
            if (msg.method === 'Runtime.consoleAPICalled') {
                const args = msg.params?.args || [];
                const text = args.map(a => String(a.value ?? '')).join(' ');
                for (const cb of listeners) {
                    cb({ type: 'console', text });
                }
            }
            else if (msg.method === 'Runtime.exceptionThrown') {
                const d = msg.params?.exceptionDetails;
                const text = d?.exception?.description || d?.text || 'exception';
                for (const cb of listeners) {
                    cb({ type: 'exception', text });
                }
            }
            else if (msg.method === 'Log.entryAdded') {
                const e = msg.params?.entry;
                if (e?.level === 'error') {
                    for (const cb of listeners) {
                        cb({ type: 'error', text: e.text || '' });
                    }
                }
            }
        };
        // Enable the domains that emit the events we surface.
        await send('Runtime.enable', {}, sessionId).catch(() => { });
        await send('Log.enable', {}, sessionId).catch(() => { });
        return {
            evaluate: async (expr) => {
                const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
                const result = res.result;
                if (result && 'value' in result) {
                    return result.value;
                }
                throw new Error(result?.description || 'evaluate returned no value');
            },
            onEvent: cb => {
                listeners.push(cb);
            },
            close: async () => {
                await send('Target.closeTarget', { targetId }).catch(() => { });
            },
        };
    };
    const close = async () => {
        try {
            ws?.close();
        }
        catch {
            // already closed
        }
        ws = null;
        if (proc && proc.exitCode === null) {
            proc.kill();
        }
        fs.rmSync(tmpDir, { recursive: true, force: true });
    };
    return { launch, newPage, close };
};
//# sourceMappingURL=cdp.js.map
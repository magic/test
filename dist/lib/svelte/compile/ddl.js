import path from 'node:path';
// Tracks who is awaiting which shared compile promise, for deadlock diagnosis
// when MAGIC_TEST_DDL is set. The old silent watchdog interval was removed: it
// wrote nothing and only "kept the process informed" — dead weight. Hold/
// release tracking stays; the __DDL map is inspectable during a hang and the
// isolation snapshot skips it (run/lib/isolation/skipProps.ts).
//
// Traces are APPENDED TO A FILE (MAGIC_TEST_DDL_FILE, default
// node_modules/.magic-test-ddl.log) — never to stdout/stderr. Parallel
// svelte compiles run while DDL-enabled tests hold the env var, and the trace
// lines interleaved with test results, making the output unreadable for
// humans and LLMs alike. A file append also bypasses the log stack, keeping
// the original reason for process._rawDebug: a logging deadlock cannot hide
// the trace that would explain it.
import fs from '@magic/fs';
const g = globalThis;
export const DDL_FILE_ENV = 'MAGIC_TEST_DDL_FILE';
export const DEFAULT_DDL_FILE = path.join('node_modules', '.magic-test-ddl.log');
/** dir whose existence is already ensured — avoids an mkdir per trace line */
let ensuredDir = null;
/** The file ddl() appends to: MAGIC_TEST_DDL_FILE, else <cwd>/node_modules/.magic-test-ddl.log */
export const ddlFile = () => process.env[DDL_FILE_ENV] || path.join(process.cwd(), DEFAULT_DDL_FILE);
export const ddl = (msg) => {
    if (!process.env.MAGIC_TEST_DDL) {
        return;
    }
    const file = ddlFile();
    try {
        const dir = path.dirname(file);
        if (ensuredDir !== dir) {
            fs.mkdirSync(dir, { recursive: true });
            ensuredDir = dir;
        }
        fs.appendFileSync(file, `[DDL] ${msg}\n`);
    }
    catch {
        // tracing must never break the run
    }
};
export const ddlHold = (key, waiter) => {
    if (!process.env.MAGIC_TEST_DDL) {
        return;
    }
    g.__DDL ??= { map: new Map() };
    const list = g.__DDL.map.get(key) ?? [];
    list.push(waiter);
    g.__DDL.map.set(key, list);
};
export const ddlRelease = (key, waiter) => {
    if (!process.env.MAGIC_TEST_DDL) {
        return;
    }
    const list = g.__DDL?.map.get(key);
    if (!list) {
        return;
    }
    const i = list.indexOf(waiter);
    if (i >= 0) {
        list.splice(i, 1);
    }
    if (list.length === 0) {
        g.__DDL.map.delete(key);
    }
};
//# sourceMappingURL=ddl.js.map
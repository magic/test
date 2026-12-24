/* ---------------------------------------------------------------------------
 * Output capture for --failed-only runs.
 *
 * In failed-only mode the run must be silent except for failing tests. Test
 * code (and the libraries it exercises) writes via console.* and
 * process.stdout/stderr.write — in BOTH the main thread and worker threads.
 * This module patches those streams and attributes every write to the test
 * that produced it via AsyncLocalStorage:
 *
 * - the unit runner's worker (src/run/worker.ts) runs its whole batch inside
 *   ONE capture scope and returns the buffered output at the end — the
 *   parent prints it only when the batch contained a failing test.
 * - main-thread test execution (src/run/test.ts) wraps EACH test in its own
 *   capture scope (als.run), so parallel tests attribute their logs exactly,
 *   and the buffer is flushed only when that test failed.
 *
 * Writes outside any capture scope (runner infrastructure: collection
 * warnings, failure details, summary) pass straight through to the real
 * streams — patching never hides the runner's own failure reporting.
 *
 * Snapshot isolation skips `console` and `process` (lib/isolation/skipProps),
 * so patching these never survives a suite-snapshot restore by accident.
 * -------------------------------------------------------------------------- */
import { AsyncLocalStorage } from 'node:async_hooks';
import util from 'node:util';
import { env } from './env.js';
const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'];
/** Per-session cap so a chatty passing test cannot grow the buffer without bound. */
const MAX_SESSION_CHARS = 512 * 1024;
const als = new AsyncLocalStorage();
let state = null;
const pushToSession = (session, chunk) => {
    if (session.truncated) {
        return;
    }
    session.chars += chunk.length;
    if (session.chars > MAX_SESSION_CHARS) {
        session.truncated = true;
        session.buffer.push('\n[... captured output truncated ...]\n');
        return;
    }
    session.buffer.push(chunk);
};
const patch = () => {
    if (state) {
        return;
    }
    state = {
        depth: 0,
        consoleOriginals: {},
        stdoutWrite: process.stdout.write.bind(process.stdout),
        stderrWrite: process.stderr.write.bind(process.stderr),
    };
    for (const method of CONSOLE_METHODS) {
        const original = console[method];
        state.consoleOriginals[method] = original;
        const patched = (...args) => {
            const session = als.getStore();
            if (session) {
                pushToSession(session, util.format(...args) + '\n');
                return;
            }
            // outside any capture scope: runner infrastructure, print live
            ;
            original(...args);
        };
        console[method] = patched;
    }
    const wrapWrite = (passthrough) => {
        const patched = (chunk, encoding, cb) => {
            const text = String(chunk);
            const session = als.getStore();
            if (session) {
                pushToSession(session, text);
            }
            else {
                passthrough(text);
            }
            if (typeof encoding === 'function') {
                ;
                encoding();
                return true;
            }
            if (typeof cb === 'function') {
                ;
                cb();
            }
            return true;
        };
        return patched;
    };
    process.stdout.write = wrapWrite(state.stdoutWrite);
    process.stderr.write = wrapWrite(state.stderrWrite);
};
const unpatch = () => {
    if (!state) {
        return;
    }
    for (const method of CONSOLE_METHODS) {
        const original = state.consoleOriginals[method];
        if (original !== undefined) {
            console[method] = original;
        }
    }
    process.stdout.write = state.stdoutWrite;
    process.stderr.write = state.stderrWrite;
    state = null;
};
/**
 * Whether --failed-only quiet mode is active in this process (env set by the
 * t.ts CLI for the unit.js child; direct-argv fallback in env.isFailedOnly).
 */
export const isOutputCaptureMode = () => env.isFailedOnly() && !env.isVerbose();
/**
 * Begin a capture scope, or return null when capture mode is off (callers
 * then just run their function). Each returned session collects the output
 * produced INSIDE its runCaptured() scope; parallel scopes attribute exactly.
 */
export const beginOutputCapture = () => {
    if (!isOutputCaptureMode()) {
        return null;
    }
    patch();
    state.depth++;
    return { buffer: [], chars: 0, truncated: false };
};
/**
 * Run fn inside the session's async context: every console/stdout/stderr
 * write fn (and anything it awaits/spawns within its async context) makes
 * lands in the session's buffer instead of the terminal.
 */
export const runCaptured = async (session, fn) => {
    if (!session) {
        return await fn();
    }
    return await als.run(session, fn);
};
/**
 * End a capture scope. When `flush` is set and the session captured
 * something, the output is written via the RAW stdout write (bypassing the
 * patch, so it can never be re-captured or swallowed) and returned - the
 * return value makes the flush testable without spying on the streams.
 */
export const endOutputCapture = (session, options = {}) => {
    if (!session) {
        return null;
    }
    if (state) {
        state.depth--;
        if (state.depth <= 0) {
            unpatch();
        }
    }
    if (options.flush && session.buffer.length > 0) {
        const label = options.label ? `: ${options.label}` : '';
        const chunk = `\n[captured output of failing tests${label}]\n${session.buffer.join('')}`;
        rawStdoutWrite(chunk);
        return chunk;
    }
    return null;
};
/**
 * Whether the streams are currently patched by ANY capture scope in this
 * process (nested scopes keep the patch alive until the last one ends).
 */
export const isOutputCaptureActive = () => state !== null;
/**
 * Run a hook (beforeAll/afterAll/beforeEach/afterEach) inside a capture
 * scope: its output is dropped on success and flushed when the hook throws
 * (a throwing hook fails the suite - that IS failure output).
 */
export const runCapturedHook = async (fn, label) => {
    const session = beginOutputCapture();
    if (!session) {
        return await fn();
    }
    let failed = false;
    try {
        return await runCaptured(session, fn);
    }
    catch (e) {
        failed = true;
        throw e;
    }
    finally {
        endOutputCapture(session, { flush: failed, label });
    }
};
/**
 * The raw (uncaptured) stdout writer, for diagnostics that must be visible
 * regardless of any active capture (used by the worker result handler in
 * src/run/lib/isolation/worker.ts).
 */
export const rawStdoutWrite = (chunk) => {
    if (state) {
        state.stdoutWrite(chunk);
        return;
    }
    process.stdout.write(chunk);
};
//# sourceMappingURL=outputCapture.js.map
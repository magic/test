export type OutputCaptureSession = {
    buffer: string[];
    /** total captured characters (capped, see MAX_SESSION_CHARS) */
    chars: number;
    truncated: boolean;
};
/**
 * Whether --failed-only quiet mode is active in this process (env set by the
 * t.ts CLI for the unit.js child; direct-argv fallback in env.isFailedOnly).
 */
export declare const isOutputCaptureMode: () => boolean;
/**
 * Begin a capture scope, or return null when capture mode is off (callers
 * then just run their function). Each returned session collects the output
 * produced INSIDE its runCaptured() scope; parallel scopes attribute exactly.
 */
export declare const beginOutputCapture: () => OutputCaptureSession | null;
/**
 * Run fn inside the session's async context: every console/stdout/stderr
 * write fn (and anything it awaits/spawns within its async context) makes
 * lands in the session's buffer instead of the terminal.
 */
export declare const runCaptured: <T>(session: OutputCaptureSession | null, fn: () => Promise<T> | T) => Promise<T>;
/**
 * End a capture scope. When `flush` is set and the session captured
 * something, the output is written via the RAW stdout write (bypassing the
 * patch, so it can never be re-captured or swallowed) and returned - the
 * return value makes the flush testable without spying on the streams.
 */
export declare const endOutputCapture: (session: OutputCaptureSession | null, options?: {
    flush?: boolean;
    label?: string;
}) => string | null;
/**
 * Whether the streams are currently patched by ANY capture scope in this
 * process (nested scopes keep the patch alive until the last one ends).
 */
export declare const isOutputCaptureActive: () => boolean;
/**
 * Run a hook (beforeAll/afterAll/beforeEach/afterEach) inside a capture
 * scope: its output is dropped on success and flushed when the hook throws
 * (a throwing hook fails the suite - that IS failure output).
 */
export declare const runCapturedHook: <T>(fn: () => T | Promise<T>, label?: string) => Promise<T>;
/**
 * The raw (uncaptured) stdout writer, for diagnostics that must be visible
 * regardless of any active capture (used by the worker result handler in
 * src/run/lib/isolation/worker.ts).
 */
export declare const rawStdoutWrite: (chunk: string) => void;

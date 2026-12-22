import { API } from 'typescript/sync';
/**
 * Process-wide singleton for the TypeScript 7 compiler API.
 *
 * TS 7 moved the compiler into a native executable: the `typescript` entry
 * point only exposes the version, and the full API lives under
 * `typescript/sync`, where every call is a synchronous round trip to a
 * spawned compiler process. The first `getTsApi()` call spawns that process
 * (unref'd, killed on process exit - tracked by the typescript package's
 * child-process cleanup); later callers reuse the same instance, so a
 * process/thread pays the spawn at most once.
 */
let api = null;
export const getTsApi = () => (api ??= new API());
//# sourceMappingURL=tsApi.js.map
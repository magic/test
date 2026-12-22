import type { AliasEntry } from '../../../types.js';
export declare const findProjectRootSync: (sourceDir: string) => string;
export declare const findConfigFileSync: (dir: string, configNames: string[]) => string | null;
export declare const parseTsConfigSync: (rootDir: string) => AliasEntry[];
export interface ResolveAliasOptions {
    includeShims?: boolean;
}
export declare const resolveAliasSync: (importPath: string, sourceFilePath: string, options?: ResolveAliasOptions) => string | null;
/**
 * Pre-resolve the alias state for the process cwd so the first aliased
 * import does not pay the bridge spawn + config import on the critical
 * path. Best-effort: a failing config surfaces on the first real lookup
 * (which retries), exactly like the async loader's init warm did.
 */
export declare const warmSyncAliases: () => void;

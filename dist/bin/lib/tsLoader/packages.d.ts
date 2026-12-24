/**
 * Package + import-map resolution helpers for the tsLoader sync hooks.
 * Extracted from src/bin/lib/tsLoader.ts.
 */
export declare const findNearestPackageJsonSync: (fromPath: string) => string;
export declare const resolveImportMapSpecifierSync: (specifier: string, pkgJsonPath: string) => string | null;

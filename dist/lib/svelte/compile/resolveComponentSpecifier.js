import path from 'node:path';
import { getCwd } from '../../../constants.js';
import { resolvePackageExport } from './resolvePackageExport.js';
/**
 * Resolve a component reference that is neither a filesystem path nor an
 * import-map specifier — a bare package specifier like `svelte-easy-crop` or
 * `@scope/ui` — to an absolute `.svelte` file through the package's svelte
 * export condition.
 *
 * This reuses the collector's own resolver (resolvePackageExport), so the
 * `component:` field, mount() calls and the prewarm all agree on what a
 * packaged component is — including subpath exports (`@scope/ui/Button`
 * pointing at `./Button.svelte`). Svelte-only packages (only a `svelte`
 * condition, no server-side entry) resolve here too: the collector already
 * knows how to find their svelte entry.
 *
 * Returns null when the specifier is path-shaped or does not resolve to a
 * `.svelte` file — callers keep their path semantics, and the resulting
 * not-found error names the specifier the user actually wrote.
 */
export const resolveComponentSpecifier = async (specifier, sourceDir) => {
    if (specifier === '' ||
        specifier.startsWith('.') ||
        specifier.startsWith('#') ||
        path.isAbsolute(specifier)) {
        return null;
    }
    const resolved = await resolvePackageExport(specifier, sourceDir ?? getCwd());
    const resolvedPath = resolved.resolvedPath;
    // The mountable component files (isSvelteFile's set). `.svelte.js` module
    // files are NOT mountable through mount() — they are module graphs, not a
    // single component — so they stay out.
    if (!resolvedPath) {
        return null;
    }
    return resolvedPath.endsWith('.svelte') || resolvedPath.endsWith('.svx') ? resolvedPath : null;
};
//# sourceMappingURL=resolveComponentSpecifier.js.map
/**
 * Shared vite.config scraping for the $app shims (env, paths).
 *
 * Both shims used to duplicate the same fragile extraction — a non-greedy
 * regex `kit:\s*\{([\s\S]*?)\}` that stops at the FIRST inner `}`, so any
 * nested object (`kit: { files: { routes: ... } }`, an adapter call with
 * braces) truncated the block and silently dropped every key after it
 * (OPEN_ISSUES §7 P1.2). This module extracts the kit block with a
 * brace-balanced, string-aware scan instead.
 *
 * Heuristic limits (documented, not bugs): `//` / `/* *\/` comments holding
 * unbalanced braces and template-literal `${}` interpolation with nested
 * backticks can still mislead the scanner. Real-world vite configs are
 * simpler than that, and the old regex was strictly worse.
 */
import { join } from 'node:path';
import fs from '@magic/fs';
const CONFIG_FILENAMES = [
    'vite.config.ts',
    'vite.config.js',
    'vite.config.mts',
    'vite.config.mjs',
    'vite.config.cjs',
];
const KIT_START = /defineConfig\s*\(\s*\{[\s\S]*?kit\s*:\s*\{/;
/**
 * Extract the inner text of the `kit: { ... }` block (outer braces
 * excluded). Brace-balanced; braces inside 'single' / "double" / `backtick`
 * strings do not count. Returns null when there is no defineConfig/kit
 * block or the braces never balance.
 */
export const extractKitBlock = (content) => {
    const m = KIT_START.exec(content);
    if (!m) {
        return null;
    }
    let depth = 1;
    let i = m.index + m[0].length;
    let quote = null;
    while (i < content.length) {
        const ch = content[i];
        if (quote !== null) {
            if (ch === '\\') {
                i += 2;
                continue;
            }
            if (ch === quote) {
                quote = null;
            }
        }
        else if (ch === "'" || ch === '"' || ch === '`') {
            quote = ch;
        }
        else if (ch === '{') {
            depth++;
        }
        else if (ch === '}') {
            depth--;
            if (depth === 0) {
                return content.slice(m.index + m[0].length, i);
            }
        }
        i++;
    }
    return null;
};
/**
 * Read the first existing vite.config.* under root and extract its kit
 * block. Returns null when no config file exists or none contains a kit
 * block. Unreadable files fall through to the next candidate (and to the
 * shims' defaults) instead of throwing.
 */
export const readKitBlock = async (root = process.cwd()) => {
    try {
        for (const name of CONFIG_FILENAMES) {
            const configPath = join(root, name);
            if (!(await fs.exists(configPath))) {
                continue;
            }
            const content = await fs.readFile(configPath, 'utf-8');
            const kitBlock = extractKitBlock(content);
            if (kitBlock) {
                return kitBlock;
            }
        }
    }
    catch {
        // unreadable config — shims fall back to defaults
    }
    return null;
};
/**
 * Scrape a scalar value token for `key` from a kit block: the raw text up
 * to the next comma/brace/newline (quotes NOT stripped). The `\b` guard
 * prevents matching `dev` inside `mydev:`. Returns undefined when absent.
 */
export const scrapeKitValue = (kitBlock, key) => {
    const m = kitBlock.match(new RegExp(`\\b${key}\\s*:\\s*([^,\\}\\n]+)`));
    const val = m?.[1]?.trim();
    return val === undefined || val === '' ? undefined : val;
};
/**
 * Like scrapeKitValue, but strips one layer of 'single' or "double" quotes.
 * An unquoted token is returned as-is (vite configs quote their strings).
 */
export const scrapeKitString = (kitBlock, key) => {
    const val = scrapeKitValue(kitBlock, key);
    if (val === undefined) {
        return undefined;
    }
    if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        return val.slice(1, -1);
    }
    return val;
};
//# sourceMappingURL=kitConfig.js.map
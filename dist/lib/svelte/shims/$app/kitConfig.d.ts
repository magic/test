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
/**
 * Extract the inner text of the `kit: { ... }` block (outer braces
 * excluded). Brace-balanced; braces inside 'single' / "double" / `backtick`
 * strings do not count. Returns null when there is no defineConfig/kit
 * block or the braces never balance.
 */
export declare const extractKitBlock: (content: string) => string | null;
/**
 * Read the first existing vite.config.* under root and extract its kit
 * block. Returns null when no config file exists or none contains a kit
 * block. Unreadable files fall through to the next candidate (and to the
 * shims' defaults) instead of throwing.
 */
export declare const readKitBlock: (root?: string) => Promise<string | null>;
/**
 * Scrape a scalar value token for `key` from a kit block: the raw text up
 * to the next comma/brace/newline (quotes NOT stripped). The `\b` guard
 * prevents matching `dev` inside `mydev:`. Returns undefined when absent.
 */
export declare const scrapeKitValue: (kitBlock: string, key: string) => string | undefined;
/**
 * Like scrapeKitValue, but strips one layer of 'single' or "double" quotes.
 * An unquoted token is returned as-is (vite configs quote their strings).
 */
export declare const scrapeKitString: (kitBlock: string, key: string) => string | undefined;

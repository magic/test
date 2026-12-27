/**
 * Local replacement for c8.
 *
 * Reads the V8 coverage JSON files Node.js writes to NODE_V8_COVERAGE,
 * merges them, remaps them through the source maps Node cached in the
 * same files and prints a text report. No external dependencies.
 */
import path from 'node:path';
import fs from '@magic/fs';
import is from '@magic/types';
import { countLines, dtsFileCoverage, readDtsCoverageResults } from '../dts/coverageResults.js';
import { convertScript, mergeFileCoverage } from './convert.js';
import { FileFilter } from './filter.js';
import { DTS_COVERAGE_EXCLUDE } from './types.js';
import { loadCoverage } from './v8read.js';
const readCache = new Map();
/** reads a source file, null when it cannot be read */
const readSource = async (p) => {
    const cached = readCache.get(p);
    if (cached !== undefined)
        return cached;
    let result;
    try {
        result = await fs.readFile(p, 'utf8');
    }
    catch {
        result = null;
    }
    readCache.set(p, result);
    return result;
};
/**
 * Reads an adjacent (`.map` file referenced by a sourceMappingURL comment)
 * or inline source map for a file. Used when Node's source-map cache has no
 * entry for a script (v8-to-istanbul falls back to the same lookup).
 */
const getSourceMapFromFile = async (filePath) => {
    let raw;
    try {
        raw = await fs.readFile(filePath, 'utf8');
    }
    catch {
        return null;
    }
    // inline data: source map
    const inline = raw.match(/\/\/[@#]\s*sourceMappingURL=data:application\/json;charset=utf-8;base64,([^\s"'`]+)/);
    if (inline && inline[1]) {
        try {
            const data = JSON.parse(Buffer.from(inline[1], 'base64').toString('utf8'));
            if (data && is.string(data.mappings)) {
                return data;
            }
        }
        catch {
            return null;
        }
    }
    // external .map file
    const ref = raw.match(/\/\/[@#]\s*sourceMappingURL=(.+)$/m);
    if (ref && ref[1]) {
        const mapPath = path.resolve(path.dirname(filePath), ref[1].trim());
        try {
            const data = JSON.parse(await fs.readFile(mapPath, 'utf8'));
            if (data && is.string(data.mappings)) {
                return data;
            }
        }
        catch {
            return null;
        }
    }
    return null;
};
/** synthesizes the V8 script coverage c8 uses for `--all` empty reports */
const emptyReportFor = async (filePath) => {
    let size = 0;
    try {
        const stat = await fs.stat(filePath);
        size = stat.size;
    }
    catch {
        size = 0;
    }
    return {
        scriptId: 0,
        url: filePath,
        functions: [
            {
                functionName: '(empty-report)',
                ranges: size > 0 ? [{ startOffset: 0, endOffset: size, count: 0 }] : [],
                isBlockCoverage: true,
            },
        ],
    };
};
/**
 * Rebuilds the executed (transpiled) source from the per-line lengths V8
 * records in its source-map cache, the same way c8 does: each line is padded
 * with dots. Only the line structure matters for remapping.
 */
const transpiledSourceFromLineLengths = (lineLengths) => {
    if (!lineLengths || !is.array(lineLengths))
        return null;
    let source = '';
    for (const length of lineLengths) {
        source += '.'.repeat(Math.max(0, length)) + '\n';
    }
    return source;
};
/**
 * Builds the merged Istanbul-style coverage map from the V8 coverage data in
 * tempDir (one FileCoverage per reportable original file).
 */
export const buildCoverageMap = async (opts) => {
    const filter = new FileFilter({
        cwd: opts.cwd,
        include: opts.include,
        exclude: opts.exclude,
        extensions: opts.extensions,
    });
    const { scripts, sourceMapCache, coveredPaths } = await loadCoverage(opts.tempDir);
    const toConvert = [];
    for (const script of scripts) {
        // urls are absolute paths after loading (c8's _normalizeProcessCov)
        const filePath = script.url;
        if (!path.isAbsolute(filePath))
            continue;
        if (!opts.excludeAfterRemap && !filter.shouldInstrument(filePath))
            continue;
        const cacheEntry = sourceMapCache[filePath];
        toConvert.push({
            script,
            sourceMap: cacheEntry?.data ?? null,
            transpiledSource: transpiledSourceFromLineLengths(cacheEntry?.lineLengths),
        });
    }
    // --all: add empty (0%) coverage for matching files that were never loaded
    if (opts.all) {
        const allFiles = await filter.globAll();
        for (const file of allFiles) {
            if (coveredPaths.has(file))
                continue;
            toConvert.push({
                script: await emptyReportFor(file),
                sourceMap: null,
                transpiledSource: null,
            });
        }
    }
    const files = new Map();
    for (const item of toConvert) {
        // scripts without a cached source map (Node records the cache only for
        // some of the scripts it loads) fall back to an inline/adjacent source
        // map on disk, the same way v8-to-istanbul does
        let sourceMap = item.sourceMap;
        if (!sourceMap) {
            sourceMap = await getSourceMapFromFile(item.script.url);
        }
        const results = await convertScript(item.script, {
            sourceMap,
            transpiledSource: item.transpiledSource,
            readSource,
            excludeAfterRemap: opts.excludeAfterRemap
                ? (p) => !filter.shouldInstrument(p)
                : undefined,
        });
        for (const fc of results) {
            mergeFileCoverage(files, fc);
        }
    }
    // .d.ts files are never executed, so the V8 pass above can never contain
    // them - and the pipeline excludes them (**/*.d.ts). Their coverage IS the
    // type-check verdict the test child wrote: a passing file is reported as
    // fully covered, a failing one as 0%. Include/exclude still apply (minus
    // the d.ts exclusion itself), so --include/--exclude behave as expected.
    if (opts.dtsResultsFile) {
        const verdicts = await readDtsCoverageResults(opts.dtsResultsFile);
        if (verdicts.length > 0) {
            const dtsFilter = new FileFilter({
                cwd: opts.cwd,
                include: opts.include,
                exclude: opts.exclude.filter(p => p !== DTS_COVERAGE_EXCLUDE),
                extensions: opts.extensions,
            });
            for (const verdict of verdicts) {
                if (files.has(verdict.file))
                    continue;
                if (!dtsFilter.shouldInstrument(verdict.file))
                    continue;
                const source = (await readSource(verdict.file)) ?? '';
                files.set(verdict.file, dtsFileCoverage(verdict.file, verdict.pass, countLines(source)));
            }
        }
    }
    return files;
};
/**
 * Finds files whose coverage was assembled from two DIFFERENT compilations of
 * the same source.
 *
 * The same source file under src/ routinely arrives twice:
 *   1. loaded directly by the tests through the project TS loader, and
 *   2. as the compiled file under dist/ (the runner itself executes from
 *      dist), remapped back onto the original src path through its source map.
 *
 * `mergeFileCoverage` matches entries by position, so when the two compilations
 * agree the merge collapses them into one entry. When `dist` is stale — built
 * from an older `src` — the remapped positions are offset, positions no longer
 * match, and the merge emits BOTH: one function name appears at two nearby
 * lines, one with a `0` count and one with real hits.
 *
 * That corrupts the report in two directions at once:
 *   - the function metric is understated (phantom zeros count as uncovered),
 *   - the statement/branch metrics are overstated, because the stale offsets
 *     land on unrelated statements and mark them covered.
 *
 * Heuristic, deliberately narrow. Repeated function names are NORMAL and must
 * not be reported — a test file is full of `{ fn: ... }` properties, classes
 * share V8's synthetic `<instance_members_initializer>`, and two unrelated
 * helpers can be called the same thing. What distinguishes the stale-build
 * case is that the two entries are within a few lines of each other (the drift
 * is small) and exactly one of them is never hit. Anything outside that shape
 * is left alone: a false "your build is stale" warning is worse than none.
 */
export const findStaleBuildFiles = (files) => {
    const stale = [];
    // V8 synthesises these names; they repeat by design and carry no identity.
    const isSynthetic = (name) => name.startsWith('<') ||
        name.includes('anonymous') ||
        // V8 infers names for anonymous callbacks from the call site, joining
        // each step with dots (`ws.addEventListener.once`,
        // `createWorkerPromise.then.traceWorkerOp.kind`). The same inferred name
        // repeats across every callback registered the same way — an `open` and
        // an `error` handler are different functions, hits differ, positions are
        // close — so they look exactly like stale-build twins. A real source
        // identifier can never contain a dot, so any dotted name is inference.
        name.includes('.') ||
        name === '';
    for (const [filePath, fc] of files) {
        const byName = new Map();
        for (const key of Object.keys(fc.f ?? {})) {
            const fnMap = fc.fnMap?.[key];
            const name = fnMap?.name;
            if (!name || isSynthetic(name))
                continue;
            const line = fnMap?.decl?.start?.line ?? fnMap?.loc?.start?.line;
            if (line === undefined)
                continue;
            let entries = byName.get(name);
            if (!entries) {
                entries = [];
                byName.set(name, entries);
            }
            entries.push({ line, hits: fc.f[key] ?? 0 });
        }
        for (const entries of byName.values()) {
            // Exactly two: more than that means the name is simply reused across
            // objects/methods (a `destroy` on ten collaborators), which is normal.
            if (entries.length !== 2)
                continue;
            const [a, b] = entries;
            if (!a || !b)
                continue;
            // one never-hit twin next to a hit one is the stale-build signature
            const mixed = (a.hits === 0) !== (b.hits === 0);
            if (!mixed)
                continue;
            if (Math.abs(a.line - b.line) <= STALE_BUILD_LINE_WINDOW) {
                stale.push(filePath);
                break;
            }
        }
    }
    return stale.sort();
};
/** How close two same-named functions may be before it looks like map drift. */
const STALE_BUILD_LINE_WINDOW = 8;
// The print entry point is stats.coverage (src/lib/stats/coverage.ts), which
// composes buildCoverageMap + printTextReport.
//# sourceMappingURL=index.js.map
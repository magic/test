/**
 * Converts V8 script coverage to Istanbul-format file coverage.
 *
 * A faithful minimal port of the v8-to-istanbul algorithm:
 *  - builds a line index for the original source (with `c8 ignore` support)
 *  - remaps V8 range offsets through the source map to original positions
 *  - records one "statement" per line, one "branch" per block range and one
 *    "function" per V8 function
 *
 * Node.js >= 12 reports coverage offsets without the CJS wrapper, so no
 * wrapper-length adjustment is needed.
 *
 * Decomposition (2026-12): this file keeps the conversion entry point
 * (convertScript / toIstanbul); the machinery lives in submodules:
 *   - convert/source.ts — CovSource line index, script source loading
 *   - convert/remap.ts  — V8 range → original offset remapping
 *   - convert/merge.ts  — istanbul merge semantics (mergeFileCoverage)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remapRange } from './convert/remap.js';
import { loadScriptSources } from './convert/source.js';
// Re-exported so consumers keep importing mergeFileCoverage from convert.js
export { mergeFileCoverage } from './convert/merge.js';
/**
 * Converts one V8 script coverage to a set of Istanbul file coverages
 * (one per original source file).
 */
export const convertScript = async (script, opts) => {
    const generatedPath = script.url.startsWith('file://')
        ? (() => {
            try {
                return fileURLToPath(script.url);
            }
            catch {
                return null;
            }
        })()
        : path.isAbsolute(script.url)
            ? script.url
            : null;
    if (!generatedPath)
        return [];
    const sources = await loadScriptSources(generatedPath, opts.sourceMap, opts.readSource, opts.transpiledSource ?? null);
    if (!sources)
        return [];
    const branches = new Map();
    const functions = new Map();
    let all = false;
    for (const fn of script.functions) {
        const isEmpty = fn.functionName === '(empty-report)';
        for (let i = 0; i < fn.ranges.length; i++) {
            const range = fn.ranges[i];
            // an empty report remaps [0, endOffset) like any other range (the
            // line counts are zeroed below regardless of the mapping)
            const loc = remapRange(sources, isEmpty ? { startOffset: 0, endOffset: range.endOffset } : range);
            if (!loc)
                continue;
            const entry = sources.originals.get(loc.path);
            if (!entry)
                continue;
            const covSource = entry.covSource;
            if (opts.excludeAfterRemap && opts.excludeAfterRemap(entry.path))
                continue;
            const lines = isEmpty ? covSource.lines : covSource.sliceRange(loc.start, loc.end);
            if (lines.length === 0)
                continue;
            if (isEmpty) {
                all = true;
                for (const line of lines)
                    line.count = 0;
            }
            const startLine = lines[0];
            const endLine = lines[lines.length - 1];
            // no clamping: c8 allows negative start columns when the range starts
            // in the newline gap before the first overlapped line
            const startCol = loc.start - startLine.start;
            const endCol = Math.min(covSource.eof, loc.end) - endLine.start;
            const reportPath = entry.path;
            if (fn.isBlockCoverage) {
                const list = branches.get(reportPath) || [];
                list.push({
                    startLine: startLine.line,
                    startCol,
                    endLine: endLine.line,
                    endCol,
                    count: range.count,
                });
                branches.set(reportPath, list);
                if (fn.functionName && i === 0) {
                    const fns = functions.get(reportPath) || [];
                    fns.push({
                        name: fn.functionName,
                        startLine: startLine.line,
                        startCol,
                        endLine: endLine.line,
                        endCol,
                        count: range.count,
                    });
                    functions.set(reportPath, fns);
                }
            }
            else if (fn.functionName) {
                const fns = functions.get(reportPath) || [];
                fns.push({
                    name: fn.functionName,
                    startLine: startLine.line,
                    startCol,
                    endLine: endLine.line,
                    endCol,
                    count: range.count,
                });
                functions.set(reportPath, fns);
            }
            for (const line of lines) {
                if (isEmpty)
                    continue; // already zeroed above
                if (loc.start <= line.start && loc.end >= line.end && !line.ignore) {
                    line.count = range.count;
                }
            }
        }
    }
    const results = [];
    for (const entry of sources.originals.values()) {
        if (opts.excludeAfterRemap && opts.excludeAfterRemap(entry.path))
            continue;
        const fc = toIstanbul(entry.path, entry.covSource, branches.get(entry.path) || [], functions.get(entry.path) || [], all);
        if (sources.generatedOnly) {
            fc.unmapped = true;
        }
        results.push(fc);
    }
    return results;
};
const toIstanbul = (originalPath, covSource, branchList, fnList, all) => {
    const statementMap = {};
    const s = {};
    covSource.lines.forEach((line, index) => {
        statementMap[String(index)] = {
            start: { line: line.line, column: 0 },
            end: { line: line.line, column: line.end - line.start },
        };
        s[String(index)] = line.ignore ? 1 : line.count;
    });
    const branchMap = {};
    const b = {};
    branchList.forEach((branch, index) => {
        const loc = {
            start: { line: branch.startLine, column: branch.startCol },
            end: { line: branch.endLine, column: Number.isFinite(branch.endCol) ? branch.endCol : 0 },
        };
        const srcLine = covSource.lines[branch.startLine - 1];
        const ignore = srcLine === undefined ? true : srcLine.ignore;
        branchMap[String(index)] = {
            type: 'branch',
            line: branch.startLine,
            loc,
            locations: [loc],
        };
        b[String(index)] = [ignore ? 1 : branch.count];
    });
    const fnMap = {};
    const f = {};
    fnList.forEach((fn, index) => {
        const loc = {
            start: { line: fn.startLine, column: fn.startCol },
            end: { line: fn.endLine, column: Number.isFinite(fn.endCol) ? fn.endCol : 0 },
        };
        const srcLine = covSource.lines[fn.startLine - 1];
        const ignore = srcLine === undefined ? true : srcLine.ignore;
        fnMap[String(index)] = { name: fn.name, decl: loc, loc, line: fn.startLine };
        f[String(index)] = ignore ? 1 : fn.count;
    });
    return {
        path: originalPath,
        all,
        statementMap,
        s,
        fnMap,
        f,
        branchMap,
        b,
    };
};
//# sourceMappingURL=convert.js.map
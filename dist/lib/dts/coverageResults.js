/**
 * Persists the per-file .d.ts type-check verdicts so the parent process
 * (t.ts -> stats.coverage) can count declaration files as covered.
 *
 * Declaration files are never executed, so V8 coverage can never report
 * anything for them. The type-check suites (lib/dts) ARE their coverage:
 * a file whose suite passes (file compiles + every declared symbol checks)
 * is reported as fully covered, a failing (or unchecked) file as 0%.
 *
 * The child (unit.js / node-test-runner.js) writes the verdicts to the JSON
 * file named by DTS_COVERAGE_FILE_ENV; t.ts points that env at its coverage
 * temp dir (which it wipes before every run, so stale verdicts cannot leak
 * between runs) and the coverage report merges them back in.
 */
import path from 'node:path';
import fs from '@magic/fs';
import is from '@magic/types';
/** env var holding the path the child writes the d.ts verdicts to */
export const DTS_COVERAGE_FILE_ENV = 'MAGIC_TEST_DTS_COVERAGE_FILE';
const onDiskFormat = (entries) => JSON.stringify({ version: 1, files: entries }, null, 2);
/**
 * Writes the verdicts to the file named by DTS_COVERAGE_FILE_ENV.
 * No-op when the env is unset (a bare `unit.js` run without the t.ts parent)
 * or when there is nothing to report. Never throws: coverage reporting must
 * not break a test run.
 */
export const writeDtsCoverageResults = async (entries) => {
    const target = process.env[DTS_COVERAGE_FILE_ENV];
    if (!target || entries.length === 0) {
        return;
    }
    try {
        await fs.mkdirp(path.dirname(target));
        await fs.writeFile(target, onDiskFormat(entries), 'utf8');
    }
    catch {
        // verdicts are best-effort; a missing file just means no d.ts coverage
    }
};
/**
 * Reads verdicts back. Tolerant by design: a missing, unreadable, truncated
 * or malformed file yields an empty list (the run simply reports no d.ts
 * coverage instead of failing).
 */
export const readDtsCoverageResults = async (file) => {
    let raw;
    try {
        raw = await fs.readFile(file, 'utf8');
    }
    catch {
        return [];
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        return [];
    }
    if (!is.object(parsed) || !is.array(parsed.files)) {
        return [];
    }
    const entries = [];
    for (const entry of parsed.files) {
        if (is.object(entry) &&
            is.string(entry.file) &&
            is.boolean(entry.pass)) {
            entries.push({
                file: entry.file,
                pass: entry.pass,
            });
        }
    }
    return entries;
};
/**
 * Builds a synthetic FileCoverage for one declaration file.
 *
 * One statement per source line, hit (pass) or not (fail). That gives the
 * text report honest per-line numbers: a checked file renders 100% with no
 * uncovered lines, a failed one renders 0% with its full line range listed.
 * Branch/function metrics stay empty (a .d.ts has neither at runtime); the
 * istanbul summarizer reports empty metrics as 100%, which is the truth here
 * - there is nothing to execute in a declaration file.
 */
export const dtsFileCoverage = (file, pass, lineCount) => {
    const statementMap = {};
    const s = {};
    const lines = Math.max(1, lineCount);
    for (let line = 1; line <= lines; line++) {
        const key = String(line);
        statementMap[key] = {
            start: { line, column: 0 },
            end: { line, column: Number.MAX_SAFE_INTEGER },
        };
        s[key] = pass ? 1 : 0;
    }
    return {
        path: file,
        all: true,
        statementMap,
        s,
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
    };
};
/** number of source lines in a file's content (trailing newline not counted) */
export const countLines = (source) => {
    const lines = source.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
    }
    return lines.length;
};
//# sourceMappingURL=coverageResults.js.map
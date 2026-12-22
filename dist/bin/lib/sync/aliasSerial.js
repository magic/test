export const serializeAliasEntries = (entries) => entries.map(entry => ({
    find: isRegex(entry.find)
        ? { __regex: { source: entry.find.source, flags: entry.find.flags } }
        : entry.find,
    replacement: entry.replacement,
}));
export const rehydrateAliasEntries = (raw) => {
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw.map(entry => ({
        find: entry.find && typeof entry.find === 'object' && '__regex' in entry.find
            ? new RegExp(entry.find.__regex.source, entry.find.__regex.flags)
            : String(entry.find),
        replacement: String(entry.replacement),
    }));
};
const isRegex = (value) => value instanceof RegExp;
//# sourceMappingURL=aliasSerial.js.map
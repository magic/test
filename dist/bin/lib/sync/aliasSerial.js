import is from '@magic/types';
export const serializeAliasEntries = (entries) => entries.map(entry => ({
    find: is.regexp(entry.find)
        ? { __regex: { source: entry.find.source, flags: entry.find.flags } }
        : entry.find,
    replacement: entry.replacement,
}));
export const rehydrateAliasEntries = (raw) => {
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw.map(entry => ({
        find: is.objectNative(entry.find) && '__regex' in entry.find
            ? new RegExp(entry.find.__regex.source, entry.find.__regex.flags)
            : String(entry.find),
        replacement: String(entry.replacement),
    }));
};
//# sourceMappingURL=aliasSerial.js.map
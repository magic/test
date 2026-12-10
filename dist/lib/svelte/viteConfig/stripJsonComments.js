export const stripJsonComments = (content) => {
    let result = '';
    let inString = false;
    let stringChar = '';
    for (let i = 0; i < content.length; i++) {
        const char = content[i];
        const nextChar = content[i + 1];
        if (!inString) {
            if (char === '"') {
                inString = true;
                stringChar = '"';
                result += char;
            }
            else if (char === "'") {
                inString = true;
                stringChar = "'";
                result += char;
            }
            else if (char === '/' && nextChar === '/') {
                while (i < content.length && content[i] !== '\n') {
                    i++;
                }
                if (i < content.length) {
                    result += '\n';
                }
            }
            else if (char === '/' && nextChar === '*') {
                while (i < content.length && !(content[i] === '*' && content[i + 1] === '/')) {
                    i++;
                }
                i++;
            }
            else {
                result += char;
            }
        }
        else {
            result += char;
            if (char === stringChar) {
                // The quote closes the string unless it is escaped: an ODD number of
                // backslashes precedes an escaped quote; an even (e.g. \\") means the
                // backslashes are themselves escaped and the quote is real.
                let backslashes = 0;
                let j = i - 1;
                while (j >= 0 && content[j] === '\\') {
                    backslashes++;
                    j--;
                }
                if (backslashes % 2 === 0) {
                    inString = false;
                }
            }
        }
    }
    return result;
};
//# sourceMappingURL=stripJsonComments.js.map
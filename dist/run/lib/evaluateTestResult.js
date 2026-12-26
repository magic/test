import is from '@magic/types';
// Direct import (not via lib/index.js): this module is served to the browser
// by the browser runtime, and the barrel pulls in node-only modules.
import { cleanFunctionString } from '../../lib/cleanFunctionString.js';
/**
 * Evaluate test result against expected value
 */
export const evaluateTestResult = async (res, expect) => {
    let exp;
    let expString;
    let pass = false;
    if (is.function(expect)) {
        exp = await expect(res);
        expString = cleanFunctionString(expect);
        if (res !== true) {
            pass = exp === res || exp === true;
        }
    }
    else if (is.array(expect)) {
        const hasPredicates = expect.some(f => is.function(f));
        if (hasPredicates) {
            expString = expect;
            const results = [];
            for (const e of expect) {
                if (is.function(e)) {
                    results.push(Boolean(await e(res)));
                }
                else if (is.null(e) || is.undefined(e)) {
                    results.push(e === res);
                }
                else if (!is.object(e)) {
                    results.push(e === res);
                }
                else {
                    results.push(is.deep.equal(e, res));
                }
            }
            exp = results;
            pass = results.every(Boolean);
        }
        else {
            exp = expect;
            expString = expect;
        }
    }
    else if (is.promise(expect)) {
        exp = await expect;
        expString = expect;
    }
    else {
        exp = expect;
        expString = expect;
    }
    if (!pass) {
        // Handle explicit boolean expectations first
        if (exp === true) {
            pass = res === true;
        }
        else if (exp === false) {
            pass = res === false;
        }
        else if (is.undefined(exp) || is.null(exp)) {
            // null/undefined expectations must match exactly (function returned falsy)
            pass = exp === res;
        }
        else if (is.string(exp) || is.number(exp)) {
            // Primitives: strict equality
            pass = exp === res;
        }
        else if (is.sameType(exp, res)) {
            // Complex types: deep equality
            pass = is.deep.equal(exp, res);
        }
    }
    return { pass, exp, expString };
};
//# sourceMappingURL=evaluateTestResult.js.map
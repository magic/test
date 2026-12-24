import is from '@magic/types';
/**
 * Walk test structure recursively, calling visitor on each test.
 * Return true from visitor to stop walking (early exit).
 */
export const walkTests = (tests, visitor) => {
    if (!tests) {
        return false;
    }
    // Handle arrays
    if (is.array(tests)) {
        return tests.some(test => {
            if (visitor(test) === true) {
                return true;
            }
            if (test.tests) {
                return walkTests(test.tests, visitor);
            }
            return false;
        });
    }
    // Handle objects
    if (is.objectNative(tests)) {
        const obj = tests;
        // Visit top-level hooks
        if (visitor(obj) === true) {
            return true;
        }
        // Recurse into nested collections
        if (obj.tests) {
            if (walkTests(obj.tests, visitor)) {
                return true;
            }
        }
        if (obj.nested) {
            if (walkTests(obj.nested, visitor)) {
                return true;
            }
        }
        // Treat other keys as nested suites — same keys runTestObject runs
        // (every key except beforeAll/afterAll/fn/tests). The walker used to
        // skip ALL siblings whenever `tests`/`nested` was present, so isolation
        // analysis never saw object-style suites mixed with a `tests` key
        // (OPEN_ISSUES §7 P1.6).
        for (const [key, value] of Object.entries(tests)) {
            if (key === 'beforeAll' || key === 'afterAll' || key === 'fn') {
                continue;
            }
            if (key === 'tests' || key === 'nested') {
                continue; // recursed into above
            }
            if (is.function(value)) {
                continue; // hooks handled by visitor
            }
            if (walkTests(value, visitor)) {
                return true;
            }
        }
    }
    return false;
};
//# sourceMappingURL=testWalker.js.map
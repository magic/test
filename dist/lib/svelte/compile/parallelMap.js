import { getCompileConcurrency } from '../../system/index.js';
// Parallel execution with a concurrency limit.
//
// The stock ceiling stays at 5 (compile work is CPU-bound and happy-dom/oxc
// parsing does not benefit from more), but the floor follows the machine: on a
// 1-CPU container five parallel compiles just queue behind each other and blow
// the per-file discovery budget. Sized from the container-aware CPU count,
// overridable with MAGIC_TEST_COMPILE_CONCURRENCY.
export const MAX_CONCURRENT = 5;
export const parallelMap = async (items, fn, concurrency = getCompileConcurrency()) => {
    const results = new Array(items.length);
    const executing = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const promise = fn(item, i).then(result => {
            results[i] = result;
            executing.splice(executing.indexOf(promise), 1);
        });
        executing.push(promise);
        if (executing.length >= concurrency) {
            await Promise.race(executing);
        }
    }
    await Promise.all(executing);
    return results;
};
//# sourceMappingURL=parallelMap.js.map
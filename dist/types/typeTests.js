// Compile-time type smoke tests for the public types (verified by `tsc`).
//
// Each `Expect` alias below resolves to `true` only if the asserted equality
// holds; if any resolves to `false`, the `export type` at the bottom makes
// `tsc` surface it. These guard the advanced-type patterns (conditional
// types, `infer` extraction, mapped types) in src/types/test.ts.
export {}
//# sourceMappingURL=typeTests.js.map

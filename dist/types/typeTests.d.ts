import type {
  Test,
  TestResult,
  TestContext,
  TestExpect,
  TestFnInput,
  CallableTestFn,
  CleanupFunction,
  SuiteHook,
  TestBeforeHook,
  TestAfterHook,
  JsonSafe,
  InputValue,
  Stats,
  EvaluateResult,
  TestObject,
  TestCollection,
  WrappedTest,
  TestItem,
} from '../index.js'
type AssertEqual<T, U> = [T] extends [U] ? ([U] extends [T] ? true : false) : false
type Expect<T extends true> = T
type FnReturnType<F> = F extends () => Promise<infer R>
  ? R
  : F extends () => infer R
    ? R
    : F extends (arg: TestContext) => Promise<infer R>
      ? R
      : F extends (arg: TestContext) => infer R
        ? R
        : unknown
type _a1 = Expect<AssertEqual<TestContext['target'], HTMLElement>>
type _a2 = Expect<AssertEqual<TestContext['unmount'], () => Promise<void>>>
type _a3 = Expect<AssertEqual<TestResult['pass'], boolean>>
type _a4 = Expect<AssertEqual<TestResult['msg'], string>>
type _a5 = Expect<AssertEqual<TestResult['key'], string>>
type _a6 = Expect<
  AssertEqual<
    Stats,
    {
      all: number
      pass: number
      fail: number
    }
  >
>
type _a7 = Expect<
  AssertEqual<
    EvaluateResult,
    {
      pass: boolean
      exp: unknown
      expString: unknown
    }
  >
>
type _a8 = Expect<AssertEqual<CleanupFunction, () => unknown | Promise<unknown>>>
type _a9 = Expect<AssertEqual<JsonSafe, string | number | boolean | null | undefined | object>>
type _a10 = Expect<
  AssertEqual<InputValue, JsonSafe | (() => unknown) | (JsonSafe | (() => unknown))[]>
>
type _b1 = Expect<AssertEqual<FnReturnType<() => string>, string>>
type _b2 = Expect<AssertEqual<FnReturnType<() => Promise<number>>, number>>
type _b3 = Expect<AssertEqual<FnReturnType<(arg: TestContext) => boolean>, boolean>>
type _b4 = Expect<AssertEqual<FnReturnType<(arg: TestContext) => Promise<string>>, string>>
type _b5 = Expect<AssertEqual<FnReturnType<unknown>, unknown>>
type _c1 = Expect<
  AssertEqual<
    TestExpect<string>,
    ((result: string) => boolean | Promise<boolean>) | string | (TestExpect<string> | string)[]
  >
>
type _d1 = Expect<AssertEqual<CallableTestFn, (...args: unknown[]) => unknown>>
type _d2 = Expect<AssertEqual<string extends TestFnInput ? true : false, true>>
type _e1 = Expect<AssertEqual<TestObject['beforeAll'], SuiteHook | undefined>>
type _e2 = Expect<AssertEqual<TestObject['afterAll'], CleanupFunction | undefined>>
type _e3 = Expect<AssertEqual<TestCollection, Test[] | TestObject>>
type _f1 = Expect<AssertEqual<TestAfterHook, () => void | Promise<void>>>
type _f2 = Expect<
  AssertEqual<
    TestBeforeHook,
    (test?: WrappedTest | TestItem) => void | CleanupFunction | Promise<void | CleanupFunction>
  >
>
export type _TypeTests = [
  _a1,
  _a2,
  _a3,
  _a4,
  _a5,
  _a6,
  _a7,
  _a8,
  _a9,
  _a10,
  _b1,
  _b2,
  _b3,
  _b4,
  _b5,
  _c1,
  _d1,
  _d2,
  _e1,
  _e2,
  _e3,
  _f1,
  _f2,
]
export {}

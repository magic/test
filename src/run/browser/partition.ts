import type { TestCollection } from '../../types.js'

import is from '@magic/types'

/**
 * Collection partition for browser mode.
 *
 * A test file default-exports a `TestCollection` (an array of `Test`, or a
 * suite object). The optional `browser` flag — valid on both leaves (`Test`)
 * and suites — decides where each LEAF runs:
 *
 *   - a node's own `browser` value wins;
 *   - otherwise it inherits the nearest ancestor suite's value;
 *   - default `false` (node).
 *
 * `partitionCollection` splits a collection into the part the node runner
 * executes (`nodeTests`, with browser leaves removed) and reports whether any
 * browser leaves exist. The browser side runs the complementary filter
 * (`browserOnly`, runtime/filter.ts) over the original module — it re-derives
 * the browser leaves with the same resolution rule, so the two halves always
 * agree.
 *
 * The walk mirrors the runner (run/suite.ts `runTestObject` + run/test.ts
 * `runTest`):
 *   - array                 -> each item is a leaf (`fn`) or nested suite
 *   - object with `fn`      -> a single leaf
 *   - object with `tests`   -> a suite; recurse into `tests`
 *   - object without those  -> named nested suites (non-meta keys that hold
 *                              a suite-like value); other keys are left as-is
 *
 * Suite hooks (`beforeAll`/`afterAll`) are preserved on any suite that keeps
 * at least one node leaf; a suite whose leaves are all browser is dropped from
 * `nodeTests` (its hooks then run only in the browser context).
 *
 * The recursion is typed as `unknown` internally: `Test` and
 * `TestCollectionObject` are structurally overlapping but not mutually
 * assignable (their `fn` types differ), and the filtered structure mirrors the
 * input collection by construction, so the result is cast once at the boundary.
 */

/** Keys that are suite metadata / structure, never named nested suites. */
const META_KEYS = new Set(['beforeAll', 'afterAll', 'fn', 'tests'])

export interface PartitionResult {
  /** Collection with browser leaves removed — what node runs (`[]` if none). */
  nodeTests: TestCollection
  /** True if at least one leaf resolved to `browser: true`. */
  hasBrowser: boolean
  /** Number of browser leaves (reporting). */
  browserCount: number
}

/** Effective `browser` flag for a node: its own value, else the inherited one. */
const resolveBrowser = (node: object, inherited: boolean): boolean => {
  const flag = (node as { browser?: unknown }).browser
  return typeof flag === 'boolean' ? flag : inherited
}

/** A value worth recursing into as a nested suite (array, or object with tests/fn). */
const isSuiteLike = (value: unknown): boolean =>
  is.array(value) || (is.objectNative(value) && ('tests' in value || 'fn' in value))

export const partitionCollection = (collection: TestCollection): PartitionResult => {
  let browserCount = 0

  /**
   * Recursively filter a node, keeping node leaves and dropping browser
   * leaves. Returns the filtered structure, or `null` when nothing was kept
   * (an all-browser suite/array is dropped).
   */
  const filter = (node: unknown, inherited: boolean): unknown => {
    if (is.array(node)) {
      const kept: unknown[] = []
      for (const item of node) {
        const filtered = filter(item, inherited)
        if (filtered !== null) {
          kept.push(filtered)
        }
      }
      return kept.length > 0 ? kept : null
    }

    if (!is.objectNative(node)) {
      return null
    }

    const resolved = resolveBrowser(node, inherited)

    // Leaf: has its own `fn`. Keep it for node, or count + drop it for browser.
    if (is.ownProp(node, 'fn')) {
      if (resolved) {
        browserCount++
        return null
      }
      return node
    }

    // Suite: preserve hooks/meta, recurse into children, drop if nothing kept.
    const result = { ...(node as Record<string, unknown>) }
    let kept = false

    if (result.tests != null) {
      const filtered = filter(result.tests, resolved)
      if (filtered !== null) {
        result.tests = filtered
        kept = true
      } else {
        delete result.tests
      }
    } else {
      // Named nested suites: recurse into suite-like non-meta keys; leave other
      // values (primitives, context/props objects) untouched via the spread.
      for (const key of Object.keys(result)) {
        if (META_KEYS.has(key) || key === 'browser') {
          continue
        }
        const child = result[key]
        if (isSuiteLike(child)) {
          const filtered = filter(child, resolved)
          if (filtered !== null) {
            result[key] = filtered
            kept = true
          } else {
            delete result[key]
          }
        }
      }
    }

    return kept ? result : null
  }

  const nodeTests = filter(collection, false)

  return {
    nodeTests: (nodeTests ?? []) as TestCollection,
    hasBrowser: browserCount > 0,
    browserCount,
  }
}

/**
 * Istanbul-style FileCoverage merge machinery — extracted from
 * src/lib/coverage/convert.ts.
 */

import type { FileCoverage, Location, Position } from '../types.js'

import is from '@magic/types'

/** `start.line|start.column|end.line|end.column`, istanbul's merge key */
export const keyFromLoc = (loc: {
  start: { line: number; column: number }
  end: { line: number; column: number }
}): string => {
  return `${loc.start.line}|${loc.start.column}|${loc.end.line}|${loc.end.column}`
}

/**
 * The narrowest `map` item that fully contains `item` (istanbul's
 * findNearestContainer): closer before-distance wins, then closer
 * after-distance. Returns the item's key or null.
 */
export const findNearestContainer = <T>(
  item: { start: { line: number; column: number }; end: { line: number; column: number } },
  map: Map<string, T>,
  getLoc: (
    x: T,
  ) => { start: { line: number; column: number }; end: { line: number; column: number } } | null,
): string | null => {
  let nearestKey: string | null = null
  let nearestDist: [number, number, number, number] | null = null
  for (const [key, mapItem] of map) {
    const mapLoc = getLoc(mapItem)
    if (!mapLoc) continue
    const distance: [number, number, number, number] = [
      item.start.line - mapLoc.start.line,
      item.start.column - mapLoc.start.column,
      mapLoc.end.line - item.end.line,
      mapLoc.end.column - item.end.column,
    ]
    if (
      distance[0] < 0 ||
      distance[2] < 0 ||
      (distance[0] === 0 && distance[1] < 0) ||
      (distance[2] === 0 && distance[3] < 0)
    ) {
      continue
    }
    if (nearestKey === null) {
      nearestKey = key
      nearestDist = distance
      continue
    }
    // istanbul quirk: the column tie-break only applies when the line
    // distance is exactly zero, not when it equals the current best's
    const closerBefore =
      distance[0] < nearestDist![0] || (distance[0] === 0 && distance[1] < nearestDist![1])
    const closerAfter =
      distance[2] < nearestDist![2] || (distance[2] === 0 && distance[3] < nearestDist![3])
    if (closerBefore || closerAfter) {
      nearestKey = key
      nearestDist = distance
    }
  }
  return nearestKey
}

export type Hits = number | number[]

export const addHits = <H extends Hits>(aHits: H, bHits: H): H => {
  if (is.number(aHits) && is.number(bHits)) {
    return (aHits + bHits) as H
  } else if (is.array(aHits) && is.array(bHits)) {
    return aHits.map((a, i) => (a || 0) + (bHits[i] || 0)) as H
  }
  return aHits
}

/**
 * istanbul-lib-coverage's mergeProp: items are keyed by location; equal keys
 * sum their hits, and an item missing on one side inherits the hits of the
 * narrowest container from the other side. The result is re-indexed in
 * order: all of a's items, then the new items from b.
 */
export const mergeProp = <M, H extends Hits>(
  aHits: Record<string, H>,
  aMap: Map<string, M>,
  bHits: Record<string, H>,
  bMap: Map<string, M>,
  itemKey: (item: M) => string,
  getLoc: (
    item: M,
  ) => { start: { line: number; column: number }; end: { line: number; column: number } } | null,
): [Record<string, H>, Map<string, M>] => {
  const aItems = new Map<string, [H, M]>()
  for (const key of Object.keys(aHits)) {
    const item = aMap.get(key)
    if (item === undefined) continue
    aItems.set(itemKey(item), [aHits[key]!, item])
  }
  const bItems = new Map<string, [H, M]>()
  for (const key of Object.keys(bHits)) {
    const item = bMap.get(key)
    if (item === undefined) continue
    bItems.set(itemKey(item), [bHits[key]!, item])
  }
  const mergedItems = new Map<string, [H, M]>()
  for (const [key, aValue] of aItems) {
    let aItemHits = aValue[0]
    const aItem = aValue[1]
    const bValue = bItems.get(key)
    if (!bValue) {
      const aLoc = getLoc(aItem)
      if (aLoc) {
        const container = findNearestContainer(aLoc, bMap, getLoc)
        if (container !== null && bHits[container] !== undefined) {
          aItemHits = addHits(aItemHits, bHits[container]!)
        }
      }
    } else {
      aItemHits = addHits(aItemHits, bValue[0])
    }
    mergedItems.set(key, [aItemHits, aItem])
  }
  for (const [key, bValue] of bItems) {
    if (mergedItems.has(key)) continue
    let bItemHits = bValue[0]
    const bItem = bValue[1]
    const bLoc = getLoc(bItem)
    if (bLoc) {
      const container = findNearestContainer(bLoc, aMap, getLoc)
      if (container !== null && aHits[container] !== undefined) {
        bItemHits = addHits(bItemHits, aHits[container]!)
      }
    }
    mergedItems.set(key, [bItemHits, bItem])
  }
  const hits: Record<string, H> = {}
  const map = new Map<string, M>()
  let i = 0
  for (const [itemHits, item] of mergedItems.values()) {
    hits[String(i)] = itemHits
    map.set(String(i), item)
    i++
  }
  return [hits, map]
}

/**
 * Merges one FileCoverage into a map of FileCoverage keyed by path, using
 * istanbul-lib-coverage merge semantics (position-based matching, container
 * hit inheritance, `all` replacement).
 */
export const mergeFileCoverage = (map: Map<string, FileCoverage>, fc: FileCoverage): void => {
  const existing = map.get(fc.path)
  if (!existing) {
    map.set(fc.path, fc)
    return
  }

  // istanbul: an empty report (all=true) never overwrites real coverage
  if (fc.all === true) return
  if (existing.all === true) {
    existing.statementMap = fc.statementMap
    existing.s = fc.s
    existing.fnMap = fc.fnMap
    existing.f = fc.f
    existing.branchMap = fc.branchMap
    existing.b = fc.b
    existing.all = false
    existing.unmapped = fc.unmapped
    return
  }

  /**
   * Merge one coverage section (statements, functions, branches) using
   * istanbul position-based semantics. Mutates `existing` in place.
   */
  const mergeCoverageSection = <M, H extends Hits>(
    targetHits: Record<string, H>,
    targetMap: Record<string, M>,
    sourceHits: Record<string, H>,
    sourceMap: Record<string, M>,
    itemKey: (item: M) => string,
    getLoc: (item: M) => { start: Position; end: Position } | null,
  ): { hits: Record<string, H>; map: Record<string, M> } => {
    const [hits, mergedMap] = mergeProp(
      targetHits,
      toMap(targetMap),
      sourceHits,
      toMap(sourceMap),
      itemKey,
      getLoc,
    )
    return { hits, map: fromMap(mergedMap) }
  }

  const s = mergeCoverageSection(
    existing.s,
    existing.statementMap,
    fc.s,
    fc.statementMap,
    (item: Location) => keyFromLoc(item),
    (item: Location) => item,
  )
  existing.s = s.hits
  existing.statementMap = s.map

  const f = mergeCoverageSection(
    existing.f,
    existing.fnMap,
    fc.f,
    fc.fnMap,
    item => keyFromLoc(item.loc),
    item => item.loc,
  )
  existing.f = f.hits
  existing.fnMap = f.map

  const b = mergeCoverageSection(
    existing.b,
    existing.branchMap,
    fc.b,
    fc.branchMap,
    item => keyFromLoc(item.locations[0]!),
    item => item.locations[0]!,
  )
  existing.b = b.hits
  existing.branchMap = b.map

  // A file is "unmapped" (generated-code line numbers) when ANY of its
  // contributions came from the no-map fallback.
  if (fc.unmapped) {
    existing.unmapped = true
  }

  collapseDuplicateFunctions(existing)
}

/**
 * Collapses function entries that describe the same function twice.
 *
 * `mergeCoverageSection` keys entries by exact position
 * (start line | start column | end line | end column). The same source file is
 * routinely covered by two compilations — loaded directly by the tests, and
 * again as the `dist` build remapped through its source map — and those two
 * remaps can describe one function with slightly different columns. The exact
 * keys then differ, the merge keeps BOTH, and the file ends up with a function
 * listed twice: one entry with the real hit count and one with a phantom `0`.
 *
 * That silently understates the function metric, and it is indistinguishable
 * from genuinely uncovered code in the report.
 *
 * Within a single original file, a function name anchored at one start line IS
 * that function — two entries cannot both be correct. So collapse entries that
 * agree on name and start line, keeping the highest hit count and the widest
 * location. Names repeated on DIFFERENT lines are left alone: that is a method
 * reused across objects, which is legitimate.
 */
export const collapseDuplicateFunctions = (fc: FileCoverage): void => {
  const f = fc.f
  const fnMap = fc.fnMap
  if (!f || !fnMap) return

  const startLine = (key: string): number | undefined => {
    const m = fnMap[key]
    return m?.decl?.start?.line ?? m?.loc?.start?.line
  }

  // name -> start line -> the surviving key
  const winners = new Map<string, Map<number, string>>()

  for (const key of Object.keys(f)) {
    const name = fnMap[key]?.name
    const line = startLine(key)
    if (!name || line === undefined) continue

    let byLine = winners.get(name)
    if (!byLine) {
      byLine = new Map<number, string>()
      winners.set(name, byLine)
    }

    const kept = byLine.get(line)
    if (kept === undefined) {
      byLine.set(line, key)
      continue
    }

    // same function seen twice: keep whichever has been hit more. Both records
    // are dropped for the loser so `f` and `fnMap` stay keyed in parallel —
    // leaving a hits entry behind with no function entry is an orphan.
    if ((f[key] ?? 0) > (f[kept] ?? 0)) {
      byLine.set(line, key)
      delete f[kept]
      delete fnMap[kept]
    } else {
      delete f[key]
      delete fnMap[key]
    }
  }
}

export const toMap = <M>(rec: Record<string, M>): Map<string, M> => {
  const m = new Map<string, M>()
  for (const k of Object.keys(rec)) m.set(k, rec[k]!)
  return m
}

export const fromMap = <M>(m: Map<string, M>): Record<string, M> => {
  const rec: Record<string, M> = {}
  for (const [k, v] of m) rec[k] = v
  return rec
}

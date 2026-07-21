// Pure comparison of current findings against a committed baseline, for the
// qa-plan-orchestrator size + dependency ratchet (WS0-3). No I/O, no
// process.env, no clock — only value comparisons over the Findings shape:
//   { oversizedModules: {path, lines}[], oversizedFunctions: {path, name, lines}[],
//     cycles: string[][], reverseDeps: {from, to, kind}[],
//     unresolvableDynamic: {file, line}[] }
//
// unresolvableDynamic is gated the same way as cycles/reverseDeps: a NEW
// entry (a dynamic import whose specifier is no longer a literal string,
// e.g. `const p = './runPhase.mjs'; await import(p)`) is a regression, not
// just a snapshot fact. Without this, rewriting a literal dynamic import
// this way makes its static edge — and any cycle/reverse-dependency it
// carried — silently vanish from the graph, and `--update` would prune the
// stale baseline entries as if the dependency had genuinely been removed.
//
// This is what makes the ratchet a ratchet rather than a snapshot: a
// baseline entry can only ever leave the baseline (via `resolved apply`,
// pruned explicitly by the CLI's --update), never grow silently. Nothing
// here mutates its arguments — every comparison filters/maps into new
// arrays.

import { findCycles, findReverseDependencies, diffFindings, CENTRAL_ENTRYPOINTS } from './graphAnalysis.mjs'

const OVERSIZED_MODULE_LINES = 200
const moduleKey = (m) => m.path
const functionKey = (f) => `${f.path}::${f.name}`

/**
 * Pure. Compares `current` findings against `baseline` findings. `ok` is
 * false if any new-* or grown-* list is non-empty. `resolved` lists baseline
 * entries no longer present in current (the module/function dropped below
 * the threshold, or the cycle/reverse-dependency no longer exists) — these
 * are exactly what a future `--update` may prune. `staleBaselineEntries` is
 * the same set, flattened and tagged with `type`, for a single "is the
 * baseline clean" check.
 */
export function compareToBaseline(baseline, current) {
  const modulesDiff = diffSized(baseline.oversizedModules, current.oversizedModules, moduleKey)
  const functionsDiff = diffSized(baseline.oversizedFunctions, current.oversizedFunctions, functionKey)
  const cyclesDiff = diffFindings(baseline.cycles, current.cycles)
  const reverseDepsDiff = diffFindings(baseline.reverseDeps, current.reverseDeps)
  const unresolvableDynamicDiff = diffFindings(baseline.unresolvableDynamic ?? [], current.unresolvableDynamic ?? [])

  const resolved = {
    modules: modulesDiff.resolved,
    functions: functionsDiff.resolved,
    cycles: cyclesDiff.removed,
    reverseDeps: reverseDepsDiff.removed,
    unresolvableDynamic: unresolvableDynamicDiff.removed,
  }

  return {
    ok:
      modulesDiff.added.length === 0 &&
      modulesDiff.grown.length === 0 &&
      functionsDiff.added.length === 0 &&
      functionsDiff.grown.length === 0 &&
      cyclesDiff.added.length === 0 &&
      reverseDepsDiff.added.length === 0 &&
      unresolvableDynamicDiff.added.length === 0,
    newOversizedModules: modulesDiff.added,
    grownModules: modulesDiff.grown,
    newOversizedFunctions: functionsDiff.added,
    grownFunctions: functionsDiff.grown,
    newCycles: cyclesDiff.added,
    newReverseDeps: reverseDepsDiff.added,
    newUnresolvableDynamic: unresolvableDynamicDiff.added,
    resolved,
    staleBaselineEntries: flattenStaleEntries(resolved),
  }
}

// added: current entries whose key has no more baseline entries left to pair
// against. grown: entries present in both, paired positionally within their
// key group after sorting each group's `lines` ascending (enriched with
// `baselineLines` so a caller can report "baseline N -> current M" without a
// second lookup). resolved: baseline entries with no more current entries
// left to pair against.
//
// Two functions can share the same `path::name` key (e.g. two oversized
// inline callbacks both measured as `<anonymous>`, or two same-named
// functions in one file). A plain `key -> item` Map collapses duplicates to
// the last-seen entry, which can hide a real growth (both keyed entries
// resolve to one baseline value) or invent a spurious one (a current entry
// gets compared against the wrong baseline sibling). Grouping by key and
// pairing each group's members by sorted line count — rather than keying a
// Map 1:1 — makes every entry in a duplicate group get its own comparison,
// and is stable under an unrelated line-count-preserving edit elsewhere in
// the group (unlike keying on startLine, which shifts whenever code above a
// function moves).
function diffSized(baselineList = [], currentList = [], keyOf) {
  const baselineGroups = groupSortedByLines(baselineList, keyOf)
  const currentGroups = groupSortedByLines(currentList, keyOf)
  const keys = [...new Set([...baselineGroups.keys(), ...currentGroups.keys()])].sort()

  return keys.reduce(
    (acc, key) => mergePairing(acc, pairGroup(baselineGroups.get(key) ?? [], currentGroups.get(key) ?? [])),
    { added: [], grown: [], resolved: [] }
  )
}

function groupSortedByLines(list, keyOf) {
  const groups = new Map()
  list.forEach((item) => {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  })
  return new Map([...groups].map(([key, items]) => [key, [...items].sort((a, b) => a.lines - b.lines)]))
}

// Pairs one key group's baseline/current members positionally (both already
// sorted ascending by `lines`). Extra current members beyond the baseline
// count are `added`; extra baseline members beyond the current count are
// `resolved`; every paired position where current exceeds baseline is
// `grown`.
function pairGroup(baseItems, currItems) {
  const pairCount = Math.min(baseItems.length, currItems.length)
  const grown = Array.from({ length: pairCount }, (_, i) => [baseItems[i], currItems[i]])
    .filter(([base, curr]) => curr.lines > base.lines)
    .map(([base, curr]) => ({ ...curr, baselineLines: base.lines }))

  return { added: currItems.slice(pairCount), grown, resolved: baseItems.slice(pairCount) }
}

function mergePairing(acc, next) {
  return {
    added: [...acc.added, ...next.added],
    grown: [...acc.grown, ...next.grown],
    resolved: [...acc.resolved, ...next.resolved],
  }
}

function flattenStaleEntries(resolved) {
  return [
    ...resolved.modules.map((entry) => ({ type: 'module', ...entry })),
    ...resolved.functions.map((entry) => ({ type: 'function', ...entry })),
    ...resolved.cycles.map((cycle) => ({ type: 'cycle', cycle })),
    ...resolved.reverseDeps.map((entry) => ({ type: 'reverseDep', ...entry })),
    ...resolved.unresolvableDynamic.map((entry) => ({ type: 'unresolvableDynamic', ...entry })),
  ]
}

/**
 * Pure. Derives the reduced Findings shape compareToBaseline consumes from
 * inventory.mjs's module records plus the whole-repo import graph.
 * `entrypoints` defaults to graphAnalysis.mjs's CENTRAL_ENTRYPOINTS.
 */
export function deriveFindings(modules, graph, entrypoints = CENTRAL_ENTRYPOINTS) {
  const oversizedModules = modules
    .filter((m) => m.lines > OVERSIZED_MODULE_LINES)
    .map((m) => ({ path: m.path, lines: m.lines }))
    .sort((a, b) => (a.path < b.path ? -1 : 1))

  const oversizedFunctions = modules
    .flatMap((m) => m.oversizedFunctions.map((fn) => ({ path: m.path, name: fn.name, lines: fn.lines })))
    .sort((a, b) => (a.path === b.path ? a.name.localeCompare(b.name) : a.path < b.path ? -1 : 1))

  return {
    oversizedModules,
    oversizedFunctions,
    cycles: findCycles(graph),
    reverseDeps: findReverseDependencies(graph, entrypoints),
    unresolvableDynamic: [...(graph.unresolvableDynamic ?? [])].sort(compareUnresolvableDynamic),
  }
}

function compareUnresolvableDynamic(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  return a.line - b.line
}

/** Pure. The sorted union of violation file paths (oversized module or
 * containing an oversized function) a Findings object names. */
export function computeViolationPaths(findings) {
  const paths = [...findings.oversizedModules.map((m) => m.path), ...findings.oversizedFunctions.map((f) => f.path)]
  return [...new Set(paths)].sort()
}

/**
 * Pure. Validates the committed assignments.json shape
 * `{ batches: string[], assignments: { [path]: batchName } }` against the
 * current violation set. `ok` is false if any violation is unassigned or
 * names a batch outside `batches` — the binding rule that makes a batch's
 * completion machine-checkable rather than a documented claim.
 */
export function validateAssignments(assignments, violations) {
  const batchSet = new Set(assignments.batches)
  const assignedPaths = Object.keys(assignments.assignments)
  const violationSet = new Set(violations)

  const unassigned = violations.filter((path) => !(path in assignments.assignments)).sort()
  const unknownBatch = assignedPaths
    .filter((path) => !batchSet.has(assignments.assignments[path]))
    .map((path) => ({ path, batch: assignments.assignments[path] }))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
  const assignedButNotAViolation = assignedPaths.filter((path) => !violationSet.has(path)).sort()

  return { ok: unassigned.length === 0 && unknownBatch.length === 0, unassigned, unknownBatch, assignedButNotAViolation }
}

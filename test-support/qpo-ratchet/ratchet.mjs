// Pure comparison of current findings against a committed baseline, for the
// qa-plan-orchestrator size + dependency ratchet (WS0-3). No I/O, no
// process.env, no clock — only value comparisons over the Findings shape:
//   { oversizedModules: {path, lines}[], oversizedFunctions: {path, name, lines}[],
//     cycles: string[][], reverseDeps: {from, to, kind}[] }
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

  const resolved = {
    modules: modulesDiff.resolved,
    functions: functionsDiff.resolved,
    cycles: cyclesDiff.removed,
    reverseDeps: reverseDepsDiff.removed,
  }

  return {
    ok:
      modulesDiff.added.length === 0 &&
      modulesDiff.grown.length === 0 &&
      functionsDiff.added.length === 0 &&
      functionsDiff.grown.length === 0 &&
      cyclesDiff.added.length === 0 &&
      reverseDepsDiff.added.length === 0,
    newOversizedModules: modulesDiff.added,
    grownModules: modulesDiff.grown,
    newOversizedFunctions: functionsDiff.added,
    grownFunctions: functionsDiff.grown,
    newCycles: cyclesDiff.added,
    newReverseDeps: reverseDepsDiff.added,
    resolved,
    staleBaselineEntries: flattenStaleEntries(resolved),
  }
}

// added: current entries whose key is absent from baseline. grown: entries
// present in both whose current.lines exceeds the baseline value (enriched
// with `baselineLines` so a caller can report "baseline N -> current M"
// without a second lookup). resolved: baseline entries whose key is absent
// from current — i.e. no longer oversized.
function diffSized(baselineList = [], currentList = [], keyOf) {
  const baselineByKey = new Map(baselineList.map((item) => [keyOf(item), item]))
  const currentByKey = new Map(currentList.map((item) => [keyOf(item), item]))

  const added = currentList.filter((item) => !baselineByKey.has(keyOf(item)))
  const grown = currentList
    .filter((item) => {
      const base = baselineByKey.get(keyOf(item))
      return base !== undefined && item.lines > base.lines
    })
    .map((item) => ({ ...item, baselineLines: baselineByKey.get(keyOf(item)).lines }))
  const resolved = baselineList.filter((item) => !currentByKey.has(keyOf(item)))

  return { added, grown, resolved }
}

function flattenStaleEntries(resolved) {
  return [
    ...resolved.modules.map((entry) => ({ type: 'module', ...entry })),
    ...resolved.functions.map((entry) => ({ type: 'function', ...entry })),
    ...resolved.cycles.map((cycle) => ({ type: 'cycle', cycle })),
    ...resolved.reverseDeps.map((entry) => ({ type: 'reverseDep', ...entry })),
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
  }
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

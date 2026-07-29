// Pure comparison of trace findings against a committed baseline. No I/O, no
// clock — only value comparisons, exactly like qpo-ratchet/ratchet.mjs.
//
// IT RATCHETS IN TWO DIRECTIONS, and which direction applies to which list is
// the design rather than an implementation detail:
//
//   VIOLATIONS are a CEILING. `untracedSpawnSites` and `untracedDispatch` may
//   only ever shrink. A new one fails the run; one that disappears is a stale
//   baseline entry `--update` prunes.
//
//   `traceEmitters` is a FLOOR. It records how many trace records each module
//   can write. Fewer than the baseline means instrumentation was DELETED — the
//   regression plan S11 §2 asks to be demonstrable, in its own words: remove one
//   `appendTrace` call and watch the ratchet go red. More is an improvement, and
//   the "stale entry" `--update` resolves is the floor being raised.
//
// One direction for both lists would either bank every deleted trace call as
// fine, or refuse every new one. Neither is what a trace ratchet is for.
import { diffFindings } from '../qpo-ratchet/graphAnalysis.mjs'

/** The shape a fresh baseline has. Also what a caller compares against when no
 * baseline has been committed yet. */
export const EMPTY_TRACE_BASELINE = Object.freeze({
  untracedSpawnSites: [],
  untracedDispatch: [],
  traceEmitters: [],
})

const rows = (value) => (Array.isArray(value) ? value : [])

// The floor comparison. Keyed by path, and an ABSENT module is read as zero
// rather than skipped: deleting the last `appendTrace` in a module drops it out
// of the findings entirely, and treating "absent" as "unchanged" would make the
// most complete form of the regression the one thing that passes.
function diffFloors(baselineList, currentList) {
  const currentByPath = new Map(rows(currentList).map((row) => [row.path, row.count]))
  const baselineByPath = new Map(rows(baselineList).map((row) => [row.path, row.count]))

  const shrunk = rows(baselineList)
    .map((row) => ({ path: row.path, count: currentByPath.get(row.path) ?? 0, baselineCount: row.count }))
    .filter((row) => row.count < row.baselineCount)
    .sort((left, right) => (left.path < right.path ? -1 : 1))

  // Raisable covers both "this module grew" and "this module is newly
  // instrumented" — the same operation on the baseline either way.
  const raisable = rows(currentList)
    .map((row) => ({ path: row.path, count: row.count, baselineCount: baselineByPath.get(row.path) ?? 0 }))
    .filter((row) => row.count > row.baselineCount)
    .sort((left, right) => (left.path < right.path ? -1 : 1))

  return { shrunk, raisable }
}

/**
 * Pure. Compares `current` findings against `baseline`.
 *
 * `ok` is false on any new violation, any shrunk emitter floor, or ANY
 * unverifiable spawn site. The last is not baselineable on purpose — the same
 * rule facadeImportAnalysis applies to unresolvable chains. A call whose options
 * object the analysis could not read is a question, and a question that can be
 * baselined becomes an answer the first time somebody runs `--update`.
 */
export function compareTraceBaseline(baseline, current) {
  const spawnDiff = diffFindings(rows(baseline.untracedSpawnSites), rows(current.untracedSpawnSites))
  const dispatchDiff = diffFindings(rows(baseline.untracedDispatch), rows(current.untracedDispatch))
  const floors = diffFloors(baseline.traceEmitters, current.traceEmitters)
  const unverifiable = rows(current.unverifiableSpawnSites)

  return {
    ok: spawnDiff.added.length === 0
      && dispatchDiff.added.length === 0
      && floors.shrunk.length === 0
      && unverifiable.length === 0,
    newUntracedSpawnSites: spawnDiff.added,
    newUntracedDispatch: dispatchDiff.added,
    shrunkEmitters: floors.shrunk,
    unverifiableSpawnSites: unverifiable,
    resolved: {
      untracedSpawnSites: spawnDiff.removed,
      untracedDispatch: dispatchDiff.removed,
      raisedFloors: floors.raisable,
    },
    // One flattened list, so "is the baseline clean" is a single check the gate
    // test can make without knowing the shape of each category.
    staleBaselineEntries: [
      ...spawnDiff.removed.map((entry) => ({ type: 'untracedSpawnSite', ...entry })),
      ...dispatchDiff.removed.map((entry) => ({ type: 'untracedDispatch', ...entry })),
      ...floors.raisable.map((entry) => ({ type: 'traceEmitters', ...entry })),
    ],
  }
}

const spawnKey = (entry) => `${entry.path}:${entry.line}:${entry.callee}`
const dispatchKey = (entry) => `${entry.path}:${entry.line}:${entry.routing}`

/**
 * Pure. The baseline `--update` should write: fixed violations dropped, raised
 * floors recorded, everything else byte-for-byte as it was.
 *
 * Spreads `baseline` first so any key this function does not know about — a
 * future note field, a rationale — survives an update untouched rather than
 * being dropped by an exactly-these-keys literal. Same rule as
 * qpo-ratchet/baselinePruning.mjs.
 *
 * Accepting a NEW violation is deliberately NOT reachable from here: the CLI
 * refuses to write when the comparison is not ok, so loosening the ratchet has
 * to arrive as a hand edit that shows up in a diff.
 */
export function pruneTraceBaseline(baseline, comparison) {
  const resolvedSpawn = new Set(comparison.resolved.untracedSpawnSites.map(spawnKey))
  const resolvedDispatch = new Set(comparison.resolved.untracedDispatch.map(dispatchKey))
  const raised = new Map(comparison.resolved.raisedFloors.map((row) => [row.path, row.count]))

  const floors = new Map(rows(baseline.traceEmitters).map((row) => [row.path, row.count]))
  for (const [path, count] of raised) floors.set(path, count)

  return {
    ...baseline,
    untracedSpawnSites: rows(baseline.untracedSpawnSites).filter((entry) => !resolvedSpawn.has(spawnKey(entry))),
    untracedDispatch: rows(baseline.untracedDispatch).filter((entry) => !resolvedDispatch.has(dispatchKey(entry))),
    traceEmitters: [...floors.entries()]
      .map(([path, count]) => ({ path, count }))
      .sort((left, right) => (left.path < right.path ? -1 : 1)),
  }
}

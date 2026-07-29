// The consolidated annotation view — PURE (pinned by tests/tracePurity.test.mjs).
//
// The store is one JSONL file per run, and `readAnnotations` takes one
// coordinate, so until now the only question it could answer was "what did I
// write about THIS run". An operator opens the board with the other question —
// "what have I flagged" — and answering it meant clicking through 56 runs.
//
// Two products, from one fold:
//
//   * `entries` — every surviving annotation, newest first, each carrying the
//     run coordinates it was written against so a row can link back.
//   * `counts_by_run` / `counts_by_feature` — the number and the tone a tag
//     needs, precomputed. A board with 56 runs cannot afford to scan the entry
//     list once per row.
//
// The fold is annotations.mjs's own. A second implementation here would be a
// second answer to "is this annotation retracted", and the two would diverge
// the first time the model changed.
import { foldAnnotations, SEVERITIES } from '../annotations.mjs'
import { DASHBOARD_VIEW_SCHEMA_VERSION } from './viewModel.mjs'

const list = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

/** Pure: the stable key one run is indexed under. All three coordinates,
 * because a feature key worked by two skills has two unrelated runs. */
export const runKeyOf = (skill, feature, runId) => `${skill}|${feature}|${runId}`

// Ascending order of seriousness, taken from the model rather than restated, so
// adding a severity there cannot leave a stale ranking here.
const rank = (severity) => SEVERITIES.indexOf(severity)

const emptyTally = () => ({ total: 0, ...Object.fromEntries(SEVERITIES.map((severity) => [severity, 0])) })

// `max_severity` is what decides a tag's TONE. Carried on the tally rather than
// derived at render time: the page would otherwise need the severity ranking
// too, and a ranking that lives in two places is a ranking that disagrees.
function tallied(rows) {
  const counts = rows.reduce((acc, row) => ({ ...acc, total: acc.total + 1, [row.severity]: acc[row.severity] + 1 }), emptyTally())
  const maxSeverity = rows.reduce((worst, row) => (rank(row.severity) > rank(worst) ? row.severity : worst), SEVERITIES[0])
  return { ...counts, max_severity: maxSeverity }
}

function indexBy(entries, pick) {
  const grouped = new Map()
  for (const entry of entries) {
    const key = pick(entry)
    grouped.set(key, [...(grouped.get(key) ?? []), entry])
  }
  // Null-prototype for the same reason buildPhaseErrors uses one: these keys
  // come from a file, and `bucket['__proto__']` on an object literal writes the
  // prototype instead of a key.
  return Object.entries(Object.fromEntries(grouped)).reduce(
    (acc, [key, rows]) => Object.assign(acc, { [key]: tallied(rows) }),
    Object.create(null)
  )
}

// Newest first by `created_at`, which is the LATEST wording's timestamp — a
// correction moves its annotation up the list, because re-reading a run and
// changing your mind about it is the freshest judgement there is.
// `first_created_at` breaks ties so the order is total, never dependent on the
// order the edge happened to walk the directories in.
const byNewest = (left, right) =>
  String(right.created_at).localeCompare(String(left.created_at))
  || String(right.first_created_at).localeCompare(String(left.first_created_at))

/**
 * Pure: the whole annotation store, reduced.
 *
 * `sets` is what the edge collected: one entry per run file, shaped
 * `{ skill, feature, run_id, records, unparsable_lines, error }` — the same
 * shape `readAnnotations` returns, plus the coordinates it was read for.
 */
export function buildAnnotationDigest(sets) {
  const readable = list(sets)

  const entries = readable
    .flatMap((set) => foldAnnotations(set.records).map((record) => ({
      ...record,
      skill: set.skill,
      feature: set.feature,
      run_id: set.run_id,
    })))
    .sort(byNewest)

  return {
    schema_version: DASHBOARD_VIEW_SCHEMA_VERSION,
    entries,
    total: entries.length,
    by_severity: Object.fromEntries(SEVERITIES.map((severity) => [severity, entries.filter((row) => row.severity === severity).length])),
    // Counted off the SURVIVING entries, not off the sets: a run whose only
    // annotation was retracted is not an annotated run.
    runs_annotated: new Set(entries.map((row) => runKeyOf(row.skill, row.feature, row.run_id))).size,
    features_annotated: new Set(entries.map((row) => row.feature)).size,
    counts_by_run: indexBy(entries, (row) => runKeyOf(row.skill, row.feature, row.run_id)),
    counts_by_feature: indexBy(entries, (row) => row.feature),
    // Damage is REPORTED. This is the one place a total is stated, so it is the
    // one place obliged to say when the total is short — a reader that quietly
    // drops what it cannot parse reports fewer annotations than were written
    // and gives no hint that it did.
    unparsable_lines: readable.reduce((sum, set) => sum + (Number.isFinite(set.unparsable_lines) ? set.unparsable_lines : 0), 0),
    unreadable: readable
      .filter((set) => set.error)
      .map((set) => ({ skill: set.skill, feature: set.feature, run_id: set.run_id, error: set.error })),
  }
}

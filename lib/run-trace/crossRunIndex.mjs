// The cross-run index L0 reads — PURE (pinned by tests/tracePurity.test.mjs).
//
// One rule, and everything here follows from it: LISTING and AGGREGATING are
// different acts.
//
//   listed      every run directory found, whatever its provenance. A run that
//               is merely absent from the board is the exact failure this plan
//               exists to remove — three run dirs sat unfinalized for months
//               without anything ever saying so.
//   aggregated  only runs the eligibility floor admits, and only those with a
//               durable record to take numbers from.
//
// An excluded run therefore appears in the listing carrying its verdict and the
// reason for it, never as a blank and never as a silent omission.
//
// COHORTS AND THE UNKNOWN SENTINEL. Runs are grouped by provenance fingerprint,
// and `UNKNOWN_FINGERPRINT` is never a group key — see eligibility.mjs's header
// for the full argument. Short version: the sentinel is a string, so a plain
// group-by reports two runs that share nothing but an absence of evidence as one
// cohort, and prints an assumption in the shape of a finding.
//
// FEATURE ORDERING is (skill, feature) and run ordering is by run id, which is
// timestamp-first — so lexical order is chronological. Input order is whatever
// the filesystem walk produced, and an index that reorders itself between two
// identical builds cannot be diffed.
import { ELIGIBILITY, partitionByEligibility } from './eligibility.mjs'

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const INDEX_SCHEMA_VERSION = 1

const orNull = (value) => (value === undefined ? null : value)
const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

// A row that cannot name its skill, feature and run is DROPPED whole. The same
// choice workbook/rows.mjs makes, for the same reason: a half-identified run
// files itself under an invented feature, which is worse than being absent.
function identified(row) {
  return Boolean(row.skill) && Boolean(row.feature) && Boolean(row.run_id)
}

// `indexed` is a fact about the DURABLE RECORD, not about provenance: a run
// directory with no record has no gate verdict and no metrics to contribute,
// whatever version produced it. It is a second, independent reason to withhold a
// run from the population, and it is reported separately so "not stamped" and
// "not yet reduced" never look like one problem.
function indexRow(row) {
  const admitted = row.eligibility.verdict === ELIGIBILITY.ELIGIBLE && row.indexed !== false
  return {
    skill: row.skill,
    feature: row.feature,
    run_id: row.run_id,
    run_key: orNull(row.run_key),
    status: orNull(row.status),
    started_at: orNull(row.started_at),
    finalized_at: orNull(row.finalized_at),
    version: orNull(row.version),
    version_drifted: row.version_drifted === true,
    fingerprint: orNull(row.fingerprint),
    // Carried through so a reader can tell "this run recorded no version" from
    // "this run's provenance could not be read" without re-deriving it from the
    // eligibility verdict's prose.
    provenance_readable: row.provenance_readable !== false,
    provenance_read_failure: orNull(row.provenance_read_failure ?? null),
    feature_type: orNull(row.feature_type),
    gate_verdict: orNull(row.gate_verdict),
    gate_violations: orNull(row.gate_violations),
    indexed: row.indexed !== false,
    index_reason: orNull(row.index_reason),
    // PER RUN, never summed into a feature total. The ~100 KB budget is a
    // per-record one, so a feature sum would answer a question nobody asked while
    // hiding the single record that blew it — and the reading that matters is the
    // trend down a feature's runs, which needs each run's own number in place.
    // Null and never 0 for a run nothing measured: see indexIo.mjs's readDurable.
    durable_bytes: orNull(row.durable_bytes ?? null),
    eligibility: row.eligibility,
    comparability: row.comparability,
    metrics_admitted: admitted,
    metrics: row.metrics && typeof row.metrics === 'object' ? row.metrics : null,
    source_kind: row.source_kind ?? 'managed',
    dashboard_key: orNull(row.dashboard_key ?? row.run_id),
    campaign: orNull(row.campaign),
    lane: orNull(row.lane),
    trial: orNull(row.trial),
    attempt: orNull(row.attempt),
    reporting_role: orNull(row.reporting_role),
    canonical_status: orNull(row.canonical_status),
    terminal: row.terminal === true,
    scored: row.scored === true,
    read_only: row.read_only === true,
  }
}

// The grouping key for one (skill, feature) pair, defined ONCE because the
// feature list and the feature COUNT are two places that must agree on what
// "one feature" is — and a key built inline twice is how they stop agreeing.
//
// The separator is written as the \u0000 ESCAPE, never as a literal NUL:
// lib/tests/source-hygiene.test.mjs rejects literal NUL bytes because they make
// a file binary to git and grep. A character that cannot occur in either half is
// still the right separator — layout.mjs SEGMENT_RE admits only
// `[A-Za-z0-9][A-Za-z0-9._-]*`, so no skill or feature name can smuggle one in
// and make two different pairs collide on one key.
const KEY_SEPARATOR = '\u0000'

const featureKeyOf = (row) => `${row.skill}${KEY_SEPARATOR}${row.feature}`

function groupFeatures(indexed) {
  const byKey = new Map()
  for (const row of indexed) {
    const key = featureKeyOf(row)
    byKey.set(key, [...(byKey.get(key) ?? []), row])
  }

  return [...byKey.values()]
    .map((featureRows) => {
      const sorted = [...featureRows].sort((left, right) => left.run_id.localeCompare(right.run_id))
      // Newest FINALIZED, matching what the `latest` pointer means on disk: it is
      // written only on finalize, so a read consumer can never land on a
      // half-written plan. The index enumerates directories so abandoned runs are
      // visible, but it does not redefine `latest` while doing so.
      const finalized = sorted.filter((row) => Boolean(row.finalized_at))
      return {
        skill: sorted[0].skill,
        feature: sorted[0].feature,
        run_count: sorted.length,
        latest_finalized_run_id: finalized.length > 0 ? finalized[finalized.length - 1].run_id : null,
        metrics_population: sorted.filter((row) => row.metrics_admitted).length,
        runs: sorted,
      }
    })
    .sort((left, right) => left.skill.localeCompare(right.skill) || left.feature.localeCompare(right.feature))
}

function countBy(items, pick) {
  const counts = {}
  for (const item of items) {
    const key = pick(item)
    if (key === null || key === undefined) continue
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

function buildCohorts(indexed) {
  const admitted = indexed.filter((row) => row.metrics_admitted)
  const byKey = new Map()
  for (const row of admitted.filter((entry) => entry.comparability.cohortable)) {
    const key = row.comparability.cohort_key
    byKey.set(key, [...(byKey.get(key) ?? []), row.run_id])
  }

  return {
    cohorts: [...byKey.entries()]
      .map(([cohortKey, runIds]) => ({ cohort_key: cohortKey, run_count: runIds.length, runs: [...runIds].sort() }))
      .sort((left, right) => left.cohort_key.localeCompare(right.cohort_key)),
    uncohorted: admitted.filter((row) => !row.comparability.cohortable).map((row) => row.run_id).sort(),
  }
}

/**
 * Pure: the whole cross-run index for a set of run rows.
 *
 * `floor` is the configured eligibility floor, or null for "no floor" — which
 * still refuses an unstamped run, because an unstamped run is not below a floor,
 * it is un-orderable (eligibility.mjs).
 */
export function buildCrossRunIndex(runRows = [], { floor = null } = {}) {
  const partition = partitionByEligibility(rows(runRows).filter(identified), { floor })
  const indexed = partition.all.map(indexRow)
  const { cohorts, uncohorted } = buildCohorts(indexed)

  return {
    index_schema_version: INDEX_SCHEMA_VERSION,
    floor: floor || null,
    features: groupFeatures(indexed),
    cohorts,
    uncohorted,
    totals: {
      features: new Set(indexed.map((row) => featureKeyOf(row))).size,
      runs: indexed.length,
      by_status: countBy(indexed, (row) => row.status),
      by_gate_verdict: countBy(indexed, (row) => row.gate_verdict),
      metrics_population: indexed.filter((row) => row.metrics_admitted).length,
      un_indexed: indexed.filter((row) => !row.indexed).length,
      excluded_by_verdict: partition.excluded_by_verdict,
    },
  }
}

const EMPTY_AGGREGATE = Object.freeze({ n: 0, sum: null, min: null, max: null, mean: null })

/**
 * Pure: `{ n, sum, min, max, mean }` for one metric id over the index's ADMITTED
 * runs only.
 *
 * `n` is returned beside every statistic and is never implied: a mean over two
 * runs and a mean over twenty are different claims, and an aggregate that hides
 * its population size invites the second reading of the first number.
 *
 * An unmeasurable field is SKIPPED, not read as zero — that collapse is exactly
 * what schema.mjs's `{ value, measurable, reason }` shape exists to prevent.
 */
export function aggregateMetric(index, metricId) {
  const values = (index?.features ?? [])
    .flatMap((feature) => feature.runs)
    .filter((row) => row.metrics_admitted)
    .map((row) => row.metrics?.[metricId])
    .filter((field) => field && typeof field === 'object' && field.measurable === true)
    .map((field) => field.value)
    .filter((value) => typeof value === 'number' && Number.isFinite(value))

  if (values.length === 0) return { ...EMPTY_AGGREGATE }

  const sum = values.reduce((total, value) => total + value, 0)
  return {
    n: values.length,
    sum,
    min: Math.min(...values),
    max: Math.max(...values),
    mean: sum / values.length,
  }
}

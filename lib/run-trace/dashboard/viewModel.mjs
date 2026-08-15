// The dashboard view model — PURE (pinned by tests/tracePurity.test.mjs).
//
// This module COMPUTES NOTHING NEW. S6 reduced the trace into run_report.json
// and S7 reduced the run tree into the cross-run index; every number below is
// already in one of them. What this module decides is what a row SAYS, and that
// is the whole job, because the same facts read two opposite ways:
//
//   phase5a, attempt 1: 31 gates pass, 3 fail
//   phase5a, attempt 2: 17 gates pass, 0 fail
//
// Rendered as "3 gate failures" that is a broken run. Rendered as "recovered on
// attempt 2 of 2" it is the review loop doing exactly its job. The second is
// what happened. The first misreading has already cost real time on this
// project, and stageRollup.mjs's own header states the rule this module carries
// to the screen: "the stage-level outcome is the LAST attempt's — reporting the
// failure as the stage's outcome would make every recovered run read as broken."
//
// THREE TALLIES, NEVER SUMMED TOGETHER. Conflating them is how a dashboard
// invents a number nothing on disk supports:
//
//   recorded errors   history. An error the run hit and then got past. phase7
//                     recorded five and still closed.
//   outstanding       completeness violations — still true at finalize. These
//                     are what an operator must act on.
//   failures          a phase whose LAST attempt ended failed. A different claim
//                     again, and on BCIN-8194's pilot the count is zero.
//
// UNSTAMPED RUNS are listed and excluded, never dropped and never paired. The
// exclusion arithmetic is eligibility.mjs's, taken through crossRunIndex.mjs
// unchanged — see their headers for why `'unknown' === 'unknown'` is true as a
// string and false as a claim.
import { ELIGIBILITY } from '../eligibility.mjs'
import { artifactAppliesToContract } from '../executionContract.mjs'
import { cloneWikiGeneration } from '../wikiGeneration.mjs'
import { phaseTokenAccounting, phaseWallTime, projectTokenUsage } from './accounting.mjs'
import { projectArtifactState } from './artifactState.mjs'

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const DASHBOARD_VIEW_SCHEMA_VERSION = 1

const list = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const orNull = (value) => (value === undefined ? null : value)
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// Every count is coerced at the point of use, not merely defaulted at the point
// of read. `attempt.steps ?? {ok:0,…}` covers a WHOLLY absent object; a
// half-written `{ok: 2}` still yields `undefined` for `failed`, and the sum
// becomes NaN — which JSON.stringify writes as `null` and the page renders as an
// em dash. A run being read WHILE it is written is the normal case here, so the
// partially-shaped object is the expected input, not the exotic one.
const count = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const counts = (value, keys) => Object.fromEntries(keys.map((key) => [key, count(value?.[key])]))

const STEP_KEYS = ['ok', 'failed', 'skipped']
const GATE_KEYS = ['pass', 'fail', 'not_yet_evaluated']
const ARTIFACT_KEYS = ['declared_in', 'declared_out', 'missing_out']
const LLM_KEYS = ['total', 'without_output']

// ---------------------------------------------------------------------------
// L0 / L1 — the cross-run views.

// An excluded run shows the VERDICT NAME, not a blank and not a generic
// "excluded". `unstamped` is permanent (the floor is forward-only),
// `below_floor` is a configuration outcome, `unreadable_provenance` is a
// filesystem problem — three different things for an operator to do.
function admissionOf(run) {
  const verdict = run.eligibility?.verdict ?? ELIGIBILITY.UNSTAMPED
  const admitted = run.metrics_admitted === true
  return {
    admitted,
    admission: {
      verdict,
      label: verdict === ELIGIBILITY.ELIGIBLE ? (run.indexed ? 'admitted' : 'not_indexed') : verdict,
      reason: orNull(run.eligibility?.reason ?? (run.indexed ? null : run.index_reason)),
    },
  }
}

/** Pure: the stable key one run's annotations are indexed under. Kept identical
 * to annotationDigest.mjs's `runKeyOf` — importing it would make this module
 * depend on the digest for a string join, and the two are pinned by
 * dashboardAnnotationDigest.test.mjs asserting the same shape. */
const runKey = (skill, feature, runId) => `${skill}|${feature}|${runId}`

// Null, not a zeroed tally, for a run nobody has annotated. `{total: 0}` and
// "never annotated" render identically as a 0 badge, and only one of them is
// worth putting on screen.
const tallyFor = (index, key) => (index && Object.hasOwn(index, key) ? index[key] : null)

function l0Run(run, countsByRun) {
  const { admitted, admission } = admissionOf(run)
  return {
    annotations: tallyFor(countsByRun, runKey(run.skill, run.feature, run.run_id)),
    skill: run.skill,
    feature: run.feature,
    run_id: run.run_id,
    status: orNull(run.status),
    started_at: orNull(run.started_at),
    finalized_at: orNull(run.finalized_at),
    // The literal word an operator reads in the version column. A stamped run
    // shows its version; an unstamped one says so rather than showing an empty
    // cell that reads as a rendering bug.
    version_label: run.version || 'unstamped',
    version: orNull(run.version),
    version_drifted: run.version_drifted === true,
    fingerprint: orNull(run.fingerprint),
    // Null for every unstamped run, so nothing downstream can group two of them.
    cohort_key: orNull(run.comparability?.cohort_key ?? null),
    cohort_reason: orNull(run.comparability?.reason ?? null),
    gate_verdict: orNull(run.gate_verdict),
    gate_violations: orNull(run.gate_violations),
    indexed: run.indexed !== false,
    index_reason: orNull(run.index_reason),
    // The measured size of this run's durable record. It is here rather than in
    // the run's own report because the report IS the record — a self-describing
    // size field states a number that its own presence falsifies (reportIo.mjs).
    // Null, never 0, for a run whose record was absent or unreadable: the render
    // layer shows an em dash, and a 0 would read as an empty record.
    durable_bytes: orNull(run.durable_bytes ?? null),
    admitted,
    admission,
    source_kind: run.source_kind ?? 'managed',
    dashboard_key: orNull(run.dashboard_key ?? run.run_id),
    campaign: orNull(run.campaign),
    lane: orNull(run.lane),
    trial: orNull(run.trial),
    attempt: orNull(run.attempt),
    reporting_role: orNull(run.reporting_role),
    canonical_status: orNull(run.canonical_status),
    terminal: run.terminal === true,
    scored: run.scored === true,
    read_only: run.read_only === true,
  }
}

// A feature needs attention when something is true NOW: the gate failed, a run
// died unfinalized, its state file could not be read, or nothing has reduced
// it. Not "an error was once recorded" — every interesting run records one of
// those.
function needsAttention(runs) {
  return runs.some((run) => (
    run.gate_verdict === 'fail' || run.status === 'abandoned' || run.status === 'unknown' || !run.indexed
  ))
}

// One TRACK is what crossRunIndex groups: a `${skill}|${feature}` pair. A
// feature key is worked by more than one skill — qa-plan-orchestrator writes
// the plan and qa-browser-test executes it — so the index hands over two
// unrelated rows for one Jira key.
function trackRow(feature, countsByRun) {
  const runs = list(feature.runs).map((run) => l0Run(run, countsByRun))
  return {
    skill: feature.skill,
    feature: feature.feature,
    run_count: feature.run_count ?? runs.length,
    population: feature.metrics_population ?? runs.filter((run) => run.admitted).length,
    latest_finalized_run_id: orNull(feature.latest_finalized_run_id),
    needs_attention: needsAttention(runs),
    runs,
  }
}

// NEWEST FIRST, on the operator's instruction. The board's question is "what
// has been happening", and the run being asked about is almost always the last
// one. The cost is real and was accepted: a feature no longer reads
// top-to-bottom as a chronology, so a plan run appears BELOW the browser run
// that consumed its output.
//
// A run with no start time still sorts LAST — an unknown time is not time zero.
// That is why the sentinel is a low character here and was a high one when this
// comparator ran ascending: reversing the comparison without reversing the
// sentinel would have floated every undated run to the top and dated it before
// every run that has a timestamp.
const NO_TIME = ''
const byStartedAtDesc = (left, right) =>
  String(right.started_at ?? NO_TIME).localeCompare(String(left.started_at ?? NO_TIME))

// The newest run a feature has, for ordering the board. Empty string for a
// feature whose runs are all undated, which sorts it last by the same rule.
const latestStart = (runs) => runs.reduce((newest, run) => {
  const started = String(run.started_at ?? NO_TIME)
  return started > newest ? started : newest
}, NO_TIME)

// Ties break on the feature key so the order is TOTAL. Two features whose
// newest run landed in the same second must not swap places between two renders
// of the same index.
const byLatestRunDesc = (left, right) =>
  right.latest_started_at.localeCompare(left.latest_started_at) || left.feature.localeCompare(right.feature)

/**
 * Pure: the per-feature-key rows, each carrying its per-skill tracks.
 *
 * The tracks are NESTED rather than replaced. Metrics arithmetic stays per
 * skill — a cohort never spans two skills, because a plan run and a browser run
 * are not two samples of one thing — while the board answers the question an
 * operator actually asks, which is "what happened to BCIN-8194".
 */
function groupByFeatureKey(index, { countsByRun = null, countsByFeature = null } = {}) {
  const byFeature = new Map()
  // `list` and not `?? []`: buildCrossRunIndex always yields an array, so a
  // non-array here is unreachable today — but every other list in this module
  // is read through the same guard, and the render layer is the worst place to
  // discover the exception. (Guard from origin/main, carried through the
  // grouping this function replaced it with.)
  for (const feature of list(index?.features)) {
    const track = trackRow(feature, countsByRun)
    byFeature.set(track.feature, [...(byFeature.get(track.feature) ?? []), track])
  }

  return [...byFeature.entries()]
    .map(([feature, tracks]) => {
      const runs = tracks.flatMap((track) => track.runs).sort(byStartedAtDesc)
      return {
        feature,
        skills: tracks,
        run_count: tracks.reduce((sum, track) => sum + track.run_count, 0),
        population: tracks.reduce((sum, track) => sum + track.population, 0),
        needs_attention: tracks.some((track) => track.needs_attention),
        annotations: tallyFor(countsByFeature, feature),
        runs,
        // Carried on the row rather than recomputed inside the comparator: a
        // sort that recomputes a max per comparison is O(n² log n) on a board
        // that already lists 56 runs.
        latest_started_at: latestStart(runs),
      }
    })
    .sort(byLatestRunDesc)
}

/**
 * Pure: the L0 board — every feature key, every run, and the population each contributes.
 *
 * `annotations` carries the operator's own notes back onto the board. It is a
 * PARAMETER because this module is inside the purity gate and may not read the
 * annotation store itself; the server collects the sets, annotationDigest.mjs
 * reduces them, and the two indexes arrive here already computed.
 */
export function buildL0(index, annotations = {}) {
  const features = groupByFeatureKey(index, annotations)

  return {
    schema_version: DASHBOARD_VIEW_SCHEMA_VERSION,
    floor: orNull(index?.floor ?? null),
    // Carried verbatim from the index. Cohorts of unstamped runs cannot appear
    // here because classifyComparability gave them a null key upstream, and
    // rebuilding the grouping locally is exactly how that guarantee gets lost.
    cohorts: list(index?.cohorts).map((cohort) => ({ ...cohort })),
    uncohorted: Array.isArray(index?.uncohorted) ? [...index.uncohorted] : [],
    totals: {
      // TWO counts, kept apart on purpose. `features` stays the index's own
      // skill-and-feature tally so `/api/index` can still be diffed field for
      // field against `runTrace.mjs index --json`; `feature_keys` is what the
      // board now shows. Redefining the first to mean the second would make the
      // dashboard and the CLI disagree about a number they both print, which is
      // the one thing README.md promises they never do.
      features: index?.totals?.features ?? features.length,
      feature_keys: features.length,
      runs: index?.totals?.runs ?? features.reduce((sum, feature) => sum + feature.run_count, 0),
      population: index?.totals?.metrics_population ?? 0,
      un_indexed: index?.totals?.un_indexed ?? 0,
      by_status: { ...(index?.totals?.by_status ?? {}) },
      by_gate_verdict: { ...(index?.totals?.by_gate_verdict ?? {}) },
      excluded_by_verdict: { ...(index?.totals?.excluded_by_verdict ?? {}) },
      needs_attention: features.filter((feature) => feature.needs_attention).length,
    },
    features,
  }
}

/**
 * Pure: one feature's run timeline, oldest run first.
 *
 * Null — not an empty timeline — for a feature the index does not hold. The two
 * look identical on screen and only one of them means "you typed the wrong key".
 *
 * Carries no delta, trend or sparkline: at n=2 per feature across two different
 * git shas, a delta is two numbers subtracted across unknown generators.
 */
export function buildFeatureTimeline(index, { skill, feature } = {}, { countsByRun = null } = {}) {
  const match = (index?.features ?? []).find((row) => row.skill === skill && row.feature === feature)
  if (!match) return null

  const runs = list(match.runs).map((run) => l0Run(run, countsByRun)).sort(byStartedAtDesc)
  return {
    schema_version: DASHBOARD_VIEW_SCHEMA_VERSION,
    skill: match.skill,
    feature: match.feature,
    run_count: match.run_count ?? runs.length,
    population: match.metrics_population ?? runs.filter((run) => run.admitted).length,
    latest_finalized_run_id: orNull(match.latest_finalized_run_id),
    runs,
    excluded: runs.filter((run) => !run.admitted),
  }
}

/**
 * Pure: one feature key's runs across EVERY skill that worked it, oldest first.
 *
 * The cross-skill counterpart to buildFeatureTimeline, which answers for one
 * skill. Null — not an empty aggregate — for a key the index does not hold: the
 * two look identical on screen and only one of them means "you typed the wrong
 * key".
 *
 * Per-skill populations are carried SEPARATELY and never summed into a single
 * metrics claim. A plan run and a browser run against that plan are not two
 * samples of one thing, and adding their populations would produce a number
 * nothing on disk supports.
 */
export function buildFeatureAggregate(index, { feature } = {}, { countsByRun = null, countsByFeature = null } = {}) {
  const tracks = (index?.features ?? []).filter((row) => row.feature === feature).map((row) => trackRow(row, countsByRun))
  if (tracks.length === 0) return null

  const runs = tracks.flatMap((track) => track.runs).sort(byStartedAtDesc)
  return {
    schema_version: DASHBOARD_VIEW_SCHEMA_VERSION,
    feature,
    annotations: tallyFor(countsByFeature, feature),
    skills: tracks,
    run_count: tracks.reduce((sum, track) => sum + track.run_count, 0),
    population: tracks.reduce((sum, track) => sum + track.population, 0),
    needs_attention: tracks.some((track) => track.needs_attention),
    runs,
    excluded: runs.filter((run) => !run.admitted),
  }
}

// ---------------------------------------------------------------------------
// L2 — per-phase error analysis.

const emptyBucket = () => ({ failures: [], gate_failures: [], steps: [], completeness: [] })

const stageOfKey = (key) => String(key ?? '').split('::')[0] || null

/**
 * Pure: every recorded error, gate failure, skipped step and completeness
 * violation, filed under the phase it belongs to.
 *
 * Null-prototype, like partitionByEligibility's cohort map and for the same
 * reason: the keys are stage names read out of a report, and
 * `bucket['__proto__']` on an object literal writes the prototype instead of a
 * key — the next read returns a non-array and every push throws.
 *
 * `completeness` is kept in its own list rather than merged into `failures`.
 * They are different claims: a recorded error is history the run got past, a
 * completeness violation is still true at finalize.
 */
export function buildPhaseErrors(report) {
  const buckets = Object.create(null)
  const at = (stage) => {
    if (!stage) return null
    if (!buckets[stage]) buckets[stage] = emptyBucket()
    return buckets[stage]
  }

  const failedStages = list(report?.errors?.failed_stages)
  const failureReasonsByKey = new Map(failedStages.map((row) => [
    row.key ?? `${row.stage}::${row.attempt}`,
    row.error ?? null,
  ]))
  for (const row of failedStages) at(row.stage)?.failures.push({ ...row })
  for (const row of list(report?.errors?.gate_failures)) at(row.stage)?.gate_failures.push({ ...row })
  for (const row of list(report?.errors?.steps_by_path)) {
    // A step row carries no stage of its own — it carries `stages[]`, one
    // <stage>::<attempt> key per place it was seen. Deduplicated to a Set so a
    // step skipped on two attempts of one phase lands on that phase once.
    const occurrences = list(row.occurrences)
    const stages = occurrences.length > 0
      ? occurrences.map((occurrence) => occurrence.stage)
      : (Array.isArray(row.stages) ? row.stages.map(stageOfKey) : [])
    for (const stage of new Set(stages)) {
      const stageOccurrences = occurrences.filter((occurrence) => occurrence.stage === stage)
      const latest = stageOccurrences[stageOccurrences.length - 1]
      const legacyStageKeys = Array.isArray(row.stages)
        ? row.stages.filter((key) => stageOfKey(key) === stage)
        : []
      const latestLegacyKey = legacyStageKeys[legacyStageKeys.length - 1]
      at(stage)?.steps.push(stageOccurrences.length === 0 ? {
        ...row,
        count: legacyStageKeys.length,
        stages: legacyStageKeys,
        sample_reason: row.step === 'phase_halt'
          ? failureReasonsByKey.get(latestLegacyKey) ?? row.sample_reason
          : row.sample_reason,
      } : {
        ...row,
        count: stageOccurrences.length,
        stages: [...new Set(stageOccurrences.map((occurrence) => occurrence.key))],
        sample_reason: latest?.reason ?? null,
        occurrences: stageOccurrences,
      })
    }
  }
  for (const row of list(report?.completeness?.violations)) at(row.stage)?.completeness.push({ ...row })

  return buckets
}

// ---------------------------------------------------------------------------
// L2 — the phase ledger.

const DISPOSITION = Object.freeze({
  NOT_RESERVED: 'not_reserved',
  NOT_RUN: 'not_run',
  CLEAN: 'closed_clean',
  RECOVERED: 'closed_recovered',
  WITH_ERRORS: 'closed_with_recorded_errors',
  FAILED: 'failed',
  PAUSED: 'paused',
  UNTRACED: 'untraced',
  SKIPPED: 'skipped',
})

const NOT_RUN_REASON = 'reserved in the pipeline, and no attempt was ever opened — the cost tracker '
  + 'recorded no start for it, so there is nothing to report beyond its absence'

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`

const attemptFailed = (attempt) =>
  attempt.gates.fail > 0 || attempt.steps.failed > 0 || attempt.failures.length > 0 || attempt.gate_failures.length > 0

// A recorded error is a failed STAGE or a failed STEP, and the two are never the
// same record — `errors.failed_stages` holds `kind: "stage"` rows with
// `lifecycle: "fail"`, while `steps.failed` counts `kind: "step"` rows with
// `status: "failed"`. Summing them cannot double-count.
//
// Counting only the stages was the third P0 item on the BCIN-8194 card ("we have
// 1 error, should surface it"). A phase-0 preflight that cannot reach Jira for
// want of credentials writes a failed STEP and no failed stage, so it moved the
// phase off `closed_clean` and then vanished from every number a reader looks
// at: the amber "N recorded" chip said zero, the "errors" filter did not match
// the phase, and the label read "closed, with 0 errors recorded" — a sentence
// that refutes itself. One helper, so the chip, the label and the headline
// cannot drift apart again.
function pairedPhaseHaltCount(failures, steps) {
  const failedKeys = new Set(failures.map((failure) => failure.key))
  const paired = new Set()
  for (const step of steps.filter((row) => row.step === 'phase_halt' && row.status === 'failed')) {
    const keys = list(step.occurrences).map((row) => row.key)
    const observed = keys.length > 0 ? keys : (Array.isArray(step.stages) ? step.stages : [])
    for (const key of observed.filter((candidate) => failedKeys.has(candidate))) paired.add(key)
  }
  return paired.size
}

const recordedErrors = (attempts, failures, steps = []) =>
  failures.length + attempts.reduce((sum, attempt) => sum + attempt.steps.failed, 0)
  - pairedPhaseHaltCount(failures, steps)

// A phase RECOVERED when an earlier attempt carried failures and the last one
// carried none. That is a fail -> pass transition with both sides on disk.
//
// A single attempt that recorded errors and still closed is NOT called
// recovered: there is no second attempt to point at, so the claim would be
// inferred rather than observed. It gets its own disposition, which says
// exactly what the trace supports — it closed, and errors were recorded on the
// way.
function classifyPhase(stage, attempts) {
  if (stage.outcome === 'not_reserved') return { disposition: DISPOSITION.NOT_RESERVED, recovery: null }
  if (attempts.length === 0) return { disposition: DISPOSITION.NOT_RUN, recovery: null }

  const final = attempts[attempts.length - 1]
  if (final.outcome === 'failed') return { disposition: DISPOSITION.FAILED, recovery: null }
  if (final.outcome === 'paused') return { disposition: DISPOSITION.PAUSED, recovery: null }
  if (final.outcome === 'untraced') return { disposition: DISPOSITION.UNTRACED, recovery: null }
  if (final.outcome === 'skipped') return { disposition: DISPOSITION.SKIPPED, recovery: null }

  const earlier = attempts.slice(0, -1)
  if (earlier.some(attemptFailed) && !attemptFailed(final)) {
    const first = earlier.find(attemptFailed)
    return {
      disposition: DISPOSITION.RECOVERED,
      recovery: {
        mode: 'across_attempts',
        resolved_on_attempt: final.attempt,
        attempts_total: attempts.length,
        cleared_gate_failures: earlier.reduce((sum, attempt) => sum + attempt.gates.fail, 0),
        // `first` is the first FAILING attempt, which is not always attempt 1 —
        // a phase can pass a round, be returned to by phase5b, fail, and pass
        // again. Its number is carried rather than assumed, because a label
        // reading "7 gate failures on attempt 1" about an attempt that had zero
        // is the same class of misstatement as calling a recovered phase broken.
        first_attempt: { attempt: first.attempt, pass: first.gates.pass, fail: first.gates.fail },
        final_attempt: { attempt: final.attempt, pass: final.gates.pass, fail: final.gates.fail },
      },
    }
  }

  const recorded = attempts.reduce((sum, attempt) => sum + attempt.failures.length, 0)
  return recorded > 0 || attempts.some(attemptFailed)
    ? { disposition: DISPOSITION.WITH_ERRORS, recovery: null }
    : { disposition: DISPOSITION.CLEAN, recovery: null }
}

// The sentence a reader actually sees, written so the recovery case carries
// BOTH sides of the transition in one breath. "3 gate failures" on its own is
// the misreading this whole module exists to prevent.
function dispositionLabel({ disposition, recovery, attempts, failures, steps }) {
  if (disposition === DISPOSITION.NOT_RESERVED) return 'not reserved — absent from the pinned profile'
  if (disposition === DISPOSITION.NOT_RUN) return 'not run — reserved in the pipeline, never opened'
  if (disposition === DISPOSITION.RECOVERED) {
    return `recovered on attempt ${recovery.resolved_on_attempt} of ${recovery.attempts_total} — `
      + `${plural(recovery.first_attempt.fail, 'gate failure')} on attempt ${recovery.first_attempt.attempt}, `
      + `${recovery.final_attempt.fail} on attempt ${recovery.resolved_on_attempt}`
  }
  if (disposition === DISPOSITION.WITH_ERRORS) {
    // The SAME count the chip shows. Reading `attempt.failures` alone here is
    // what produced "closed, with 0 errors recorded" for a phase whose only
    // error was a failed step.
    const recorded = recordedErrors(attempts, failures, steps)
    const where = attempts.length === 1 ? 'its single attempt' : `${attempts.length} attempts`
    return `closed, with ${plural(recorded, 'error')} recorded during ${where}`
  }
  if (disposition === DISPOSITION.FAILED) return 'failed — its last attempt ended in failure'
  if (disposition === DISPOSITION.PAUSED) return 'paused — opened and never closed'
  if (disposition === DISPOSITION.UNTRACED) return 'untraced — the cost tracker saw it and the trace did not'
  if (disposition === DISPOSITION.SKIPPED) return 'skipped'
  return 'closed'
}

const nameOf = (path) => String(path ?? '').split('/').pop() || String(path ?? '')

function missingArtifactCausality(path) {
  const value = String(path ?? '').replaceAll('\\', '/')
  if (value.endsWith('/objects_to_create.seed.normalized.json') || value.endsWith('/objects_to_create.seed.json')) {
    return {
      producer: 'init', consumer: 'dependency_classification', source_type: 'optional user seed',
      activation_condition: '--objects-to-create was supplied',
      absence_reason: 'no object seed was supplied for this run',
      impact: 'Stage 2 classifies dependencies from the QA plan and inventory instead of auditing a user seed',
    }
  }
  if (value.endsWith('/objects_audit_report.md')) {
    return {
      producer: 'dependency_classification', consumer: 'operator review', source_type: 'v2-only report',
      activation_condition: 'execution contract v2 and seed audit mode',
      absence_reason: 'not applicable to the active contract or no seed audit was requested',
      impact: 'none for a v3 run; inventory and canonical shard evidence replace this legacy report',
    }
  }
  return null
}

function genericMissingArtifactCausality(artifact, touch = null) {
  const touches = list(artifact?.touched_by)
  const output = touches.find((row) => row.direction === 'out') ?? (touch?.direction === 'out' ? touch : null)
  const input = touches.find((row) => row.direction === 'in') ?? (touch?.direction === 'in' ? touch : null)
  return {
    producer: output?.key?.split('::')[0] ?? 'external or optional input',
    consumer: input?.key?.split('::')[0] ?? 'operator/completeness review',
    source_type: output ? 'generated stage artifact' : 'prefeed or optional input',
    activation_condition: 'the trace declared or referenced this path for the active stage attempt',
    absence_reason: 'the run recorded the path but no readable bytes exist at that physical location',
    impact: output ? 'the producing stage cannot prove its promised output' : 'the consumer ran without this optional or pre-supplied input',
  }
}

const causalityFor = (artifact, touch = null) => (
  missingArtifactCausality(artifact?.path) ?? genericMissingArtifactCausality(artifact, touch)
)

// `{ value, measurable, reason }` collapsed for display WITHOUT losing the
// third state. An unmeasurable token count is not zero — schema.mjs's whole
// shape exists to stop that read — so it renders null beside its reason.
const fieldValue = (field) => (isObject(field) && field.measurable === true ? field.value : null)
const fieldReason = (field) => (isObject(field) && field.measurable !== true ? orNull(field.reason) : null)

function llmRow(call, bytesByPath = new Map()) {
  return {
    call_id: orNull(call.call_id),
    stage: orNull(call.stage),
    attempt: orNull(call.attempt),
    lifecycle: orNull(call.lifecycle),
    agent_name: orNull(call.agent_name),
    model: fieldValue(call.model),
    model_source: orNull(call.model_source),
    runtime: orNull(call.runtime),
    receipt_required: orNull(call.receipt_required),
    receipt_status: orNull(call.receipt_status),
    model_reason: fieldReason(call.model),
    ...projectTokenUsage(call.tokens),
    token_source: orNull(call.token_source),
    duration_ms: orNull(call.duration_ms),
    timing_source: orNull(call.timing_source),
    prompt_path: orNull(call.prompt_path),
    prompt_bytes: call.prompt_path ? orNull(bytesByPath.get(call.prompt_path)) : null,
    output_path: orNull(call.output_path),
    // Carried so the phase's INPUT list can name it. The manifest is what the
    // dispatch was built from — as much an input as the prompt — and until now
    // it reached the page only through the artifact panel's llm-path join.
    manifest_path: orNull(call.manifest_path),
  }
}

function artifactRow(artifact, touch, applicability = null) {
  const state = projectArtifactState(artifact, applicability)
  const projectedConflict = artifact.artifact_state_conflict === true || state.artifact_state_conflict
  const historicalProjection = touch.via === 'producer_contract_historical_projection'
  return {
    name: nameOf(artifact.path),
    path: orNull(artifact.path),
    direction: orNull(touch.direction),
    ts: orNull(touch.ts),
    origin: historicalProjection ? ORIGIN.PRODUCER_ATTRIBUTED : orNull(artifact.origin),
    via: orNull(touch.via),
    ownership_source: orNull(artifact.ownership_source),
    ownership_role: orNull(artifact.ownership_role),
    ownership_reason: orNull(artifact.ownership_reason),
    bytes: orNull(artifact.bytes),
    sha256: orNull(artifact.sha256),
    state_key: orNull(artifact.state_key),
    trace_missing: artifact.trace_missing === true,
    present: artifact.present === true,
    relocated_to: orNull(artifact.relocated_to),
    relocation_present: artifact.relocation_present === true,
    ...state,
    artifact_state_source: projectedConflict ? 'report_projection' : state.artifact_state_source,
    artifact_state_conflict: projectedConflict,
    on_disk: typeof artifact.on_disk === 'boolean' ? artifact.on_disk : null,
    causality: state.missing ? causalityFor(artifact, touch) : null,
  }
}

// Artifacts carry no stage of their own — they carry `touched_by[]`, one entry
// per <stage>::<attempt> that read or wrote them. Indexing that way is what
// lets one file appear as phase2's output and phase5a's input without being
// duplicated in the report.
function artifactsByAttemptKey(report, applicabilityByPath) {
  const byKey = new Map()
  for (const artifact of list(report?.artifacts)) {
    for (const touch of list(artifact.touched_by)) {
      const rows = byKey.get(touch.key) ?? []
      byKey.set(touch.key, [...rows, artifactRow(artifact, touch, applicabilityByPath.get(artifact.path))])
    }
  }
  return byKey
}

function groupBy(rows, pick) {
  const byKey = new Map()
  for (const row of rows) {
    const key = pick(row)
    byKey.set(key, [...(byKey.get(key) ?? []), row])
  }
  return byKey
}

// A phase's inputs are its ARGUMENTS as much as its reads, and the argument
// half is null for every run written before invocation capture existed. Null,
// never `{}`: an empty parameter table states as measured fact the very thing
// nobody measured. The reason is carried so the row says which it is.
const NOT_CAPTURED_INVOCATION = 'no invocation record — this run predates parameter capture, so what this '
  + 'phase was called with was never written down. That is a gap in the record, not a phase called with nothing'

function invocationRow(invocation) {
  if (!isObject(invocation)) {
    return { measurable: false, reason: NOT_CAPTURED_INVOCATION, entry: null, params: [], prompt_paths: [], manifest_path: null }
  }
  const params = isObject(invocation.params) ? invocation.params : {}
  return {
    measurable: true,
    reason: null,
    entry: orNull(invocation.entry),
    // Flattened to rows in declaration order, so the page renders a table
    // without having to decide how to walk an object it did not build.
    params: Object.entries(params).map(([key, value]) => ({
      key,
      value: typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value),
    })),
    prompt_paths: Array.isArray(invocation.prompt_paths) ? [...invocation.prompt_paths] : [],
    manifest_path: orNull(invocation.manifest_path),
  }
}

function projectedArtifactCounts(attempt, artifacts, scanComplete) {
  const recorded = counts(attempt.artifacts, ARTIFACT_KEYS)
  if (!scanComplete) return recorded
  const byPath = new Map(artifacts
    .filter((row) => row.state_key === attempt.key && row.direction === 'out' && row.origin === ORIGIN.DECLARED)
    .map((row) => [row.path, row]))
  const scanDelta = [...byPath.values()].reduce((sum, row) => {
    if (row.missing === true && row.trace_missing !== true) return sum + 1
    if (row.missing !== true && row.trace_missing === true) return sum - 1
    return sum
  }, 0)
  return {
    ...recorded,
    missing_out: Math.max(0, recorded.missing_out + scanDelta),
  }
}

function attemptRow({
  attempt, failuresByKey, gateFailuresByKey, artifactsByKey, llmByKey,
  invocationsByKey, executionByKey, artifactScanComplete, standing,
}) {
  const execution = executionByKey.get(attempt.key) ?? {}
  const artifacts = artifactsByKey.get(attempt.key) ?? []
  return {
    attempt: attempt.attempt,
    key: attempt.key,
    invocation: invocationRow(invocationsByKey.get(attempt.key)),
    outcome: orNull(attempt.outcome),
    traced: attempt.traced === true,
    opened_at: orNull(attempt.opened_at),
    ended_at: orNull(attempt.ended_at),
    duration_ms: orNull(attempt.duration_ms),
    timing_source: orNull(attempt.timing_source),
    lifecycle_source: orNull(attempt.lifecycle_source),
    execution_mode: orNull(execution.execution_mode),
    execution_mode_reason: orNull(execution.execution_mode_reason),
    expected_llm_calls: orNull(execution.expected_llm_calls),
    execution_steps: list(execution.execution_steps).map((step) => ({ ...step })),
    steps: counts(attempt.steps, STEP_KEYS),
    gates: counts(attempt.gates, GATE_KEYS),
    artifact_counts: projectedArtifactCounts(attempt, artifacts, artifactScanComplete),
    llm_counts: counts(attempt.llm_calls, LLM_KEYS),
    failures: failuresByKey.get(attempt.key) ?? [],
    gate_failures: gateFailuresByKey.get(attempt.key) ?? [],
    artifacts,
    llm_calls: llmByKey.get(attempt.key) ?? [],
    standing,
  }
}

// `standing` and the recovery sentence are both decided by POSITION in this
// list, so the list has to be ordered and unique before either is read. The
// reducer's own attemptsFromCost folds by attempt number (last wins) and sorts
// ascending; a report the pipeline wrote therefore arrives already in this
// shape and passes through unchanged. A HAND-EDITED one is served verbatim, and
// out-of-order attempts crown the wrong "final" while a repeated number yields
// "…on attempt 2, 0 on attempt 2" — a transition narrated from an attempt to
// itself. Normalizing here is one guard; it is not a schema check, and it does
// not make the report trustworthy in any other respect.
// Only a row that already carries a finite NUMBER is folded. Coercing would
// make the guard its own silent deletion: `Number(undefined)` is NaN, a Map
// treats every NaN as ONE key, so every unnumbered row would collapse into the
// last — three attempts rendering as "its single attempt" with no trace of the
// two that went. `Number(null)` is 0, which would fold a null onto a real
// attempt 0. A row whose number cannot be read is UNORDERABLE, not identical to
// the next such row: it is kept, in input order, after the ones that can be
// placed. Every attempt the pipeline writes is a finite integer >= 1
// (normalizeAttempt), so a real report folds and sorts exactly as before.
// A number, or a string that IS one — a hand-edited report quotes its numbers
// as often as not, and `"2"` sorting after `2` would crown the wrong attempt.
// Everything else reads as absent: `Number(null)` and `Number('')` are both 0,
// which would fold a null onto a real attempt 0.
function attemptNumber(value) {
  if (Number.isFinite(value)) return value
  if (typeof value !== 'string' || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function orderedAttempts(attempts) {
  const byNumber = new Map()
  const unorderable = []
  for (const attempt of list(attempts)) {
    const number = attemptNumber(attempt.attempt)
    if (number === null) unorderable.push(attempt)
    else byNumber.set(number, attempt)
  }
  const ordered = [...byNumber.entries()].sort(([left], [right]) => left - right).map(([, attempt]) => attempt)
  return [...ordered, ...unorderable]
}

function returnResolutionOf(stage, disposition, invocation) {
  const target = invocation.params.find((row) => row.key === 'return_to_phase')?.value ?? null
  if (!target || !disposition.startsWith('closed')) return null
  return {
    target,
    status: 'resolved',
    reason: `historical invocation input — ${stage} subsequently closed`,
  }
}

function closureContextOf(stage, disposition, provenance) {
  const reuse = isObject(provenance?.evidence_reuse) ? provenance.evidence_reuse : null
  const families = Array.isArray(reuse?.families_reused) ? reuse.families_reused : []
  if (stage !== 'phase0_5' || !disposition.startsWith('closed') || !families.includes('figma')) return null
  return {
    mode: 'carried_evidence',
    source_run_id: orNull(reuse.source_run_id ?? provenance.evidence_reused_from),
    reason: 'Figma evidence was carried forward; live Figma authentication was not rerun',
  }
}

function phaseAttempts(stage, indexes) {
  const attempts = orderedAttempts(stage.attempts).map((attempt, position, all) => attemptRow({
    attempt,
    ...indexes,
    standing: position === all.length - 1 ? 'final' : 'superseded',
  }))
  return attempts.map((attempt) => ({ ...attempt, had_failures: attemptFailed(attempt) }))
}

function phaseIdentity({ stage, note, disposition, recovery, attempts, bucket, invocation, provenance }) {
  return {
    stage: stage.stage,
    gate: orNull(stage.gate),
    index: orNull(stage.index),
    label: note?.label || stage.stage,
    note: note?.note ?? null,
    post_completion: stage.post_completion === true,
    ran: stage.ran === true,
    outcome: orNull(stage.outcome),
    disposition,
    disposition_label: dispositionLabel({ disposition, recovery, attempts, failures: bucket.failures, steps: bucket.steps }),
    is_failure: disposition === DISPOSITION.FAILED,
    not_run_reason: disposition === DISPOSITION.NOT_RUN ? NOT_RUN_REASON : null,
    not_reserved_reason: disposition === DISPOSITION.NOT_RESERVED ? 'absent from this run’s pinned static profile; no call was allocated or skipped' : null,
    recovery,
    return_resolution: returnResolutionOf(stage.stage, disposition, invocation),
    closure_context: closureContextOf(stage.stage, disposition, provenance),
  }
}

const phaseExecution = (execution) => ({
  execution_mode: orNull(execution.execution_mode),
  execution_mode_reason: orNull(execution.execution_mode_reason),
  expected_llm_calls: orNull(execution.expected_llm_calls),
  execution_steps: list(execution.execution_steps).map((step) => ({ ...step })),
})

const phaseTotals = (attempts, bucket) => ({
  attempts: attempts.length,
  gates_pass: attempts.reduce((sum, attempt) => sum + attempt.gates.pass, 0),
  gates_fail: attempts.reduce((sum, attempt) => sum + attempt.gates.fail, 0),
  steps_ok: attempts.reduce((sum, attempt) => sum + attempt.steps.ok, 0),
  steps_failed: attempts.reduce((sum, attempt) => sum + attempt.steps.failed, 0),
  steps_skipped: attempts.reduce((sum, attempt) => sum + attempt.steps.skipped, 0),
  llm_calls: attempts.reduce((sum, attempt) => sum + attempt.llm_calls.length, 0),
  duration_ms: attempts.reduce((sum, attempt) => sum + (attempt.duration_ms ?? 0), 0),
  errors_recorded: recordedErrors(attempts, bucket.failures, bucket.steps),
  gate_failures: bucket.gate_failures.length,
})

const phaseArtifacts = (attempts) => ({
  in: attempts.flatMap((attempt) => attempt.artifacts.filter((row) => row.direction === 'in')),
  out: attempts.flatMap((attempt) => attempt.artifacts.filter((row) => row.direction === 'out')),
})

const promptRow = (call) => ({
  attempt: call.attempt,
  agent_name: call.agent_name,
  prompt_path: call.prompt_path,
  prompt_bytes: call.prompt_bytes,
  manifest_path: call.manifest_path,
})

const outputRow = (call) => ({
  attempt: call.attempt,
  agent_name: call.agent_name,
  output_path: call.output_path,
})

const phaseCallFiles = (attempts) => ({
  prompts: attempts.flatMap((attempt) => attempt.llm_calls
    .filter((call) => call.prompt_path || call.manifest_path).map(promptRow)),
  agent_outputs: attempts.flatMap((attempt) => attempt.llm_calls.filter((call) => call.output_path).map(outputRow)),
})

function phaseRow({ stage, notes, phaseErrors, indexes, provenance }) {
  const note = notes[stage.gate] ?? null
  const attempts = phaseAttempts(stage, indexes)
  const { disposition, recovery } = classifyPhase(stage, attempts)
  const bucket = phaseErrors[stage.stage] ?? emptyBucket()
  const invocation = attempts.length > 0 ? attempts[attempts.length - 1].invocation : invocationRow(null)
  const execution = attempts.length > 0 ? attempts[attempts.length - 1] : {}
  const llmCalls = attempts.flatMap((attempt) => attempt.llm_calls)
  const outstanding = bucket.completeness
  return {
    ...phaseIdentity({ stage, note, disposition, recovery, attempts, bucket, invocation, provenance }),
    ...phaseExecution(execution),
    attempts,
    ...phaseWallTime(attempts),
    ...phaseTokenAccounting(llmCalls),
    totals: phaseTotals(attempts, bucket),
    artifacts: phaseArtifacts(attempts),
    invocation,
    ...phaseCallFiles(attempts),
    llm_calls: llmCalls,
    steps: bucket.steps,
    errors: { recorded: bucket.failures, gate_failures: bucket.gate_failures },
    outstanding,
    outstanding_count: outstanding.length,
  }
}

// THE ABSENT PROMPT NEEDS A REASON, not a blank. Every run written before
// v0.15.68.0 has none — the field requestModel.mjs read had no producer — and a
// blank panel would read as "this run was started with no instruction", which is
// false of every run ever made. Same `{ measurable, reason }` discipline
// schema.mjs applies to a token count it cannot source.
const NOT_CAPTURED = 'no operator prompt was recorded for this run. Runs capture it from '
  + '--request-file; a run started without that flag, or started before the flag existed, '
  + 'has nothing to show here — this is a gap in the record, not an absence of instruction'

// The run's OWN account of the gap, when it recorded one, in place of the generic
// sentence above. The generic one has to cover every cause at once — no flag, a
// flag pointing at a typo, a run older than the flag — so it names them all and
// commits to none. A run that checked knows which it was, and saying "could not
// read /tmp/req.txt (ENOENT)" is the difference between a gap a reader can close
// and a gap they can only shrug at. Absent on every run made before the capture
// record existed, which is exactly when the generic sentence is still the truth.
function captureGapReason(capture) {
  if (!isObject(capture) || capture.captured === true) return NOT_CAPTURED
  const reason = String(capture.reason ?? '').trim()
  return reason ? reason : NOT_CAPTURED
}

function operatorRequestOf(request, capture = null) {
  if (!isObject(request) || !String(request.text ?? '').trim()) {
    return {
      measurable: false,
      reason: captureGapReason(capture),
      text: null,
      sha256: null,
      captured_at: null,
      amendments: [],
    }
  }
  return {
    measurable: true,
    reason: null,
    text: String(request.text),
    bytes: typeof request.bytes === 'number' ? request.bytes : null,
    sha256: orNull(request.sha256),
    captured_at: orNull(request.captured_at),
    source: orNull(request.source),
    // An amended request is a change of ask mid-run. It never re-routes the run
    // — the first capture stays authoritative — so it renders beside the
    // original rather than replacing it.
    amendments: list(request.amendments).map((row) => ({
      text: String(row.text ?? ''),
      sha256: orNull(row.sha256),
      captured_at: orNull(row.captured_at),
    })),
  }
}

// ---------------------------------------------------------------------------
// L2 — the artifact panel: the ledger UNIONED with what is actually on disk.
//
// The ledger is built from `io` records alone, so it shows only what a phase
// DECLARED. BCIN-8194's pilot declares 26 files and its run directory holds
// 190: every spawn manifest, every `*.prompt.txt` sidecar, drafts/, eval/,
// logs/ and the .bak-* files were invisible in a tool whose job is to make a
// run legible.
//
// THE SCAN IS A PARAMETER. This module is pinned pure by tracePurity.test.mjs
// precisely so it can be pointed at a half-written run and at a fixture with
// equal confidence, so the walk happens at the server edge and arrives here as
// data. `scanned` absent is a real and different state from `scanned` empty —
// the first means nobody looked.

const ORIGIN = Object.freeze({
  DECLARED: 'declared',
  REFERENCED: 'referenced',
  PRODUCER_ATTRIBUTED: 'producer-attributed',
  RUN_SYSTEM: 'run-system',
  UNDECLARED: 'undeclared',
})

const artifactApplies = (artifact, executionContract) => artifactAppliesToContract(artifact?.path, executionContract)

const isCanonicalObjectStorePath = (path) => {
  const value = String(path ?? '').replaceAll('\\', '/')
  return value.includes('/objects_to_create/')
    && (value.endsWith('/manifest.json') || value.endsWith('/metadata.json') || value.includes('/shards/'))
}

function withCanonicalV3ScanArtifacts(report, scanned, executionContract) {
  if (executionContract?.version !== 3 || executionContract?.status !== 'valid' || !isObject(scanned)) return report
  const stage = list(report.stages).find((row) => row.stage === 'dependency_classification')
  const attempts = list(stage?.attempts)
  const attempt = attempts.length > 0 ? attempts[attempts.length - 1].attempt : 1
  const key = `dependency_classification::${attempt}`
  const known = new Set(list(report.artifacts).map((artifact) => artifact.path))
  const inferred = list(scanned.files)
    .filter((file) => !known.has(file.path) && isCanonicalObjectStorePath(file.path))
    .map((file) => ({
      path: file.path, declared: false, present: true, missing: false,
      bytes: file.bytes ?? null, sha256: null, directions: ['out'],
      touched_by: [{ key, direction: 'out', ts: file.mtime ?? null, via: 'v3_canonical_layout' }],
    }))
  return { ...report, artifacts: [...list(report.artifacts), ...inferred] }
}

const NOT_WALKED = 'the run directory was not walked for this view, so this list is the declared '
  + 'ledger only — files no phase declared are absent from it rather than absent from the run'

// Every path an llm record names. These are the agent prompt, the manifest and
// the subagent's output: inputs and outputs as real as any declared file, and
// already recorded — the panel simply never joined them.
function llmPaths(report) {
  const byPath = new Map()
  for (const call of list(report?.llm_calls)) {
    const key = `${call.stage}::${call.attempt}`
    for (const [field, direction] of [['prompt_path', 'in'], ['manifest_path', 'in'], ['output_path', 'out']]) {
      const path = call[field]
      if (!path) continue
      const rows = byPath.get(path) ?? []
      byPath.set(path, [...rows, { key, direction, ts: null, via: field }])
    }
  }
  return byPath
}

function ledgerRow(artifact, applicability = null) {
  const state = projectArtifactState(artifact, applicability)
  return {
    name: nameOf(artifact.path),
    path: orNull(artifact.path),
    rel_path: null,
    origin: artifact.declared === false ? ORIGIN.REFERENCED : ORIGIN.DECLARED,
    ownership_source: null,
    ownership_role: null,
    ownership_reason: null,
    bytes: orNull(artifact.bytes),
    mtime: null,
    sha256: orNull(artifact.sha256),
    state_key: orNull(artifact.state_key),
    trace_missing: state.missing,
    present: artifact.present === true,
    relocated_to: orNull(artifact.relocated_to),
    relocation_present: artifact.relocation_present === true,
    ...state,
    causality: state.missing ? causalityFor(artifact) : null,
    on_disk: false,
    directions: Array.isArray(artifact.directions) ? [...artifact.directions] : [],
    touched_by: list(artifact.touched_by).map((touch) => ({ ...touch })),
  }
}

function scannedRow(file, touches) {
  const historical = touches.length > 0
    && touches.every((touch) => touch.via === 'producer_contract_historical_projection')
  const referenced = touches.length > 0 && !historical
  const ownership = isObject(file.ownership) ? file.ownership : null
  const origin = referenced
    ? ORIGIN.REFERENCED
    : ownership?.role === 'run_system'
      ? ORIGIN.RUN_SYSTEM
      : ownership?.owner
        ? ORIGIN.PRODUCER_ATTRIBUTED
        : ORIGIN.UNDECLARED
  return {
    name: nameOf(file.path),
    path: orNull(file.path),
    rel_path: orNull(file.rel_path),
    origin,
    ownership_source: orNull(ownership?.source),
    ownership_role: orNull(ownership?.role),
    ownership_reason: orNull(ownership?.reason),
    bytes: typeof file.bytes === 'number' ? file.bytes : null,
    mtime: orNull(file.mtime),
    // Null, not a computed hash. The scan deliberately does not hash — the
    // ledger already carries what each phase recorded, and `/api/artifact`
    // serves the served bytes' sha on demand.
    sha256: null,
    state_key: null,
    trace_missing: false,
    present: true,
    relocated_to: null,
    relocation_present: false,
    missing: false,
    causality: null,
    on_disk: true,
    directions: [...new Set(touches.map((touch) => touch.direction))],
    touched_by: touches,
  }
}

function projectedOwnershipTouch(file, report) {
  const owner = file?.ownership?.owner
  if (!owner) return []
  const stage = list(report?.stages).find((row) => row.stage === owner)
  const attempts = orderedAttempts(stage?.attempts)
  const requestedAttempt = Number(file.ownership.attempt)
  const targetAttempt = Number.isInteger(requestedAttempt) && requestedAttempt > 0
    ? attempts.find((attempt) => attemptNumber(attempt.attempt) === requestedAttempt)
    : attempts[attempts.length - 1]
  return targetAttempt?.key ? [{
    key: targetAttempt.key,
    direction: file.ownership.direction ?? 'out',
    ts: file.mtime ?? null,
    via: 'producer_contract_historical_projection',
  }] : []
}

// The ledger's row WINS on a collision: it carries the sha the phase recorded
// and the attempt keys that touched it, which the walk cannot know. The walk
// contributes only what the ledger lacks — that the file is there now, its
// current size and its mtime.
function mergeRows(ledger, file) {
  const staleNonPresent = ['not_supplied', 'not_applicable', 'skipped', 'relocated', 'missing_required']
    .includes(ledger.artifact_state)
  return {
    ...ledger,
    rel_path: orNull(file.rel_path),
    mtime: orNull(file.mtime),
    bytes: ledger.bytes ?? (typeof file.bytes === 'number' ? file.bytes : null),
    present: true,
    relocated_to: null,
    relocation_present: false,
    missing: false,
    causality: null,
    ...(staleNonPresent ? {
      artifact_state: 'present',
      artifact_state_source: 'report_projection',
      artifact_state_conflict: true,
    } : {}),
    on_disk: true,
  }
}

function withScanValidatedRelocations(artifacts, scanComplete) {
  if (!scanComplete) return artifacts
  const byPath = new Map(artifacts.filter((row) => row.path).map((row) => [row.path, row]))
  const resolves = (path, visited = new Set()) => {
    if (!path || visited.has(path)) return false
    const row = byPath.get(path)
    if (!row) return false
    if (row.on_disk === true) return true
    return row.relocated_to ? resolves(row.relocated_to, new Set(visited).add(path)) : false
  }
  return artifacts.map((row) => {
    if (!row.relocated_to || row.on_disk === true) return row
    const relocationPresent = resolves(row.relocated_to)
    const promisedOutput = row.origin === ORIGIN.DECLARED && row.directions.includes('out')
    if (relocationPresent) return {
      ...row,
      relocation_present: true,
      artifact_state: 'relocated',
      artifact_state_source: 'report_projection',
      missing: false,
      causality: null,
    }
    return promisedOutput ? {
      ...row,
      relocation_present: false,
      artifact_state: 'missing_required',
      artifact_state_source: 'report_projection',
      artifact_state_conflict: true,
      missing: true,
      causality: `the relocation destination ${row.relocated_to} is not present in the complete disk scan`,
    } : { ...row, relocation_present: false }
  })
}

function artifactPanel(report, scanned, executionContract, applicabilityByPath) {
  const ledger = new Map(list(report?.artifacts)
    .map((artifact) => [artifact.path, ledgerRow(artifact, applicabilityByPath.get(artifact.path))]))
  const referenced = llmPaths(report)

  if (!isObject(scanned)) {
    return {
      artifacts: [...ledger.values()],
      scan: { ran: false, reason: NOT_WALKED, complete: false, errors: [], truncated: null, files_seen: 0 },
    }
  }

  const scannedFiles = list(scanned.files)
  const errors = list(scanned.errors)
  const truncated = orNull(scanned.truncated)
  const scanComplete = errors.length === 0 && truncated === null
  const files = scannedFiles.filter((file) => (
    ledger.has(file.path) || artifactAppliesToContract(file.rel_path ?? file.path, executionContract)
  ))
  const seen = new Set()
  const merged = files.map((file) => {
    seen.add(file.path)
    const known = ledger.get(file.path)
    const tracedTouches = referenced.get(file.path) ?? []
    const producerTouches = projectedOwnershipTouch(file, report)
    const touches = [...tracedTouches, ...producerTouches.filter((projected) => !tracedTouches.some((traced) => (
      traced.key === projected.key && traced.direction === projected.direction
    )))]
    return known ? mergeRows(known, file) : scannedRow(file, touches)
  })

  // A DECLARED artifact the walk did not find is kept, not dropped. That is the
  // completeness gate's entire subject — an output a phase promised and never
  // wrote — and deleting the row because the file is absent would delete the
  // finding along with it.
  const notOnDisk = [...ledger.entries()].filter(([path]) => !seen.has(path)).map(([, row]) => (
    scanComplete && row.present === true
      ? {
          ...row,
          present: false,
          missing: true,
          artifact_state: 'missing_required',
          artifact_state_source: 'report_projection',
          artifact_state_conflict: true,
          causality: row.causality ?? 'trace recorded this artifact as present, but the complete disk scan did not find it',
          on_disk: false,
        }
      : row
  ))
  const artifacts = withScanValidatedRelocations([...merged, ...notOnDisk], scanComplete)
  return {
    artifacts,
    scan: {
      ran: true,
      reason: null,
      // Blindness reported as completeness is the failure this tool exists to
      // remove; a walk that could not read a directory has not seen the run.
      complete: scanComplete,
      errors: errors.map((error) => ({ ...error })),
      truncated,
      files_seen: scannedFiles.length,
    },
  }
}

const artifactTotals = (artifacts) => ({
  total: artifacts.length,
  declared: artifacts.filter((row) => row.origin === ORIGIN.DECLARED).length,
  referenced: artifacts.filter((row) => row.origin === ORIGIN.REFERENCED).length,
  producer_attributed: artifacts.filter((row) => row.origin === ORIGIN.PRODUCER_ATTRIBUTED).length,
  run_system: artifacts.filter((row) => row.origin === ORIGIN.RUN_SYSTEM).length,
  undeclared: artifacts.filter((row) => row.origin === ORIGIN.UNDECLARED).length,
  on_disk: artifacts.filter((row) => row.on_disk).length,
  missing: artifacts.filter((row) => row.missing).length,
})

function metricRows(metrics) {
  return Object.entries(isObject(metrics) ? metrics : {}).map(([id, field]) => ({
    id,
    value: fieldValue(field),
    measurable: isObject(field) ? field.measurable === true : false,
    reason: fieldReason(field),
  }))
}

function metricsWithScanProjection(metrics, panel) {
  if (panel.scan.complete !== true) return metrics
  const missing = panel.artifacts.filter((row) => row.missing && row.origin === ORIGIN.DECLARED).length
  return metrics.map((row) => row.id === 'artifacts_missing'
    ? { ...row, value: missing, measurable: true, reason: null }
    : row)
}

function completenessWithScanProjection(report, panel) {
  const base = report.completeness ?? {}
  const violations = list(base.violations).map((row) => ({ ...row }))
  if (base.evaluated !== true || panel.scan.complete !== true) {
    return { verdict: base.verdict || 'not_yet_evaluated', evaluated: base.evaluated === true, reason: orNull(base.reason), violations }
  }
  const known = new Set(violations.map((row) => row.detail))
  const diskViolations = panel.artifacts.filter((row) => row.missing && row.origin === ORIGIN.DECLARED)
    .filter((row) => ![...known].some((detail) => String(detail).includes(row.path)))
    .map((row) => {
      const outputTouches = row.touched_by.filter((candidate) => candidate.direction === 'out')
      const key = row.state_key ?? outputTouches[outputTouches.length - 1]?.key ?? null
      const [stage, attempt] = String(key ?? '').split('::')
      return {
        type: 'missing_declared_artifact', gate: null, stage: stage || null,
        attempt: Number(attempt) || null, index: Number.MAX_SAFE_INTEGER,
        detail: `${key ?? 'unknown stage'} declared the output ${row.path} and its relocation destination is not on disk`,
      }
    })
  const projected = [...violations, ...diskViolations]
  return {
    verdict: projected.length > 0 ? 'fail' : (base.verdict || 'pass'),
    evaluated: true,
    reason: orNull(base.reason),
    violations: projected,
  }
}

function headlineOf({ phases, report, metrics, health, stateReadFailure }) {
  const violations = list(report?.completeness?.violations)
  const metric = (id) => metrics.find((row) => row.id === id)
  const wallClock = metric('wall_clock_ms')
  const tokenTotal = metric('llm_tokens_total')
  const tokenSource = metric('llm_tokens_source')
  const unmeasuredCalls = metric('llm_tokens_unmeasured_calls')
  const usd = metric('llm_cost_usd') ?? metric('llm_cost_usd_total')
  const tokenValue = isObject(tokenTotal?.value) ? tokenTotal.value.total : tokenTotal?.value
  const completeUsd = unmeasuredCalls?.value === 0 && usd?.measurable === true
  return {
    // A FIFTH claim, and the one that qualifies `trace_trustworthy` itself: the
    // sticky write-failure flag lives in run.json, so a run.json nobody could
    // read reports zero write failures for want of anywhere to look. Kept as
    // its own boolean rather than folded into trace_trustworthy because the
    // remediation differs — a damaged trace is lost work, an unreadable
    // run.json is often a chmod away from being answerable.
    run_state_readable: stateReadFailure === null,
    // Instrumentation health is a FOURTH claim, kept out of the three tallies
    // and never silently zero. An unparsable trace line or a failed trace write
    // means the run's own record is incomplete, so every number beside it is a
    // floor rather than a count — and a dashboard that reduced a truncated
    // trace to a clean board would be the bug this subsystem exists to remove.
    trace_trustworthy: health.unparsable_lines === 0 && health.write_failures.length === 0,
    trace_unparsable_lines: health.unparsable_lines,
    trace_write_failures: health.write_failures.length,
    phases_total: phases.length,
    phases_closed: phases.filter((row) => row.disposition.startsWith('closed')).length,
    phases_not_run: phases.filter((row) => row.disposition === DISPOSITION.NOT_RUN).length,
    phases_failed: phases.filter((row) => row.is_failure).length,
    phases_recovered: phases.filter((row) => row.disposition === DISPOSITION.RECOVERED).length,
    phases_with_recorded_errors: phases.filter((row) => row.totals.errors_recorded > 0).length,
    // History, kept apart from `outstanding` on purpose — see the module header.
    errors_recorded: phases.reduce((sum, row) => sum + row.totals.errors_recorded, 0),
    gate_failures: phases.reduce((sum, row) => sum + row.totals.gate_failures, 0),
    gate_verdict: report?.completeness?.verdict || 'not_yet_evaluated',
    outstanding: violations.length,
    llm_calls: phases.reduce((sum, row) => sum + row.llm_calls.length, 0),
    wall_clock_ms: wallClock?.measurable === true ? orNull(wallClock.value) : null,
    wall_clock_reason: wallClock?.reason ?? null,
    llm_tokens_total: tokenTotal?.measurable === true ? orNull(tokenValue) : null,
    llm_tokens_reason: tokenTotal?.reason ?? null,
    llm_tokens_source: tokenSource?.measurable === true ? orNull(tokenSource.value) : null,
    llm_tokens_unmeasured_calls: unmeasuredCalls?.measurable === true ? orNull(unmeasuredCalls.value) : null,
    llm_cost_usd: completeUsd ? usd.value : null,
    metrics_total: metrics.length,
    metrics_unmeasurable: metrics.filter((row) => !row.measurable).length,
  }
}

/**
 * Pure: everything L2 shows for one run.
 *
 * `phaseNotes` maps a GATE id to `{ label, note }` — the caller's own phase
 * legend. It is a parameter rather than an import because this module is shared
 * across skills and each has its own pipeline; a phase with no note still
 * renders, labelled by its stage id.
 *
 * Null for no report, so the caller can answer 404 instead of serving an empty
 * page that reads as a run with nothing in it.
 */
export function buildRunDetail({
  report, phaseNotes = {}, scanned = null, executionContract = null, executionEvidence = null, runtimeEvidence = null,
} = {}) {
  if (!isObject(report)) return null

  const applicabilityByPath = new Map(list(executionEvidence?.artifacts).map((row) => [row.path, row]))
  const filteredReport = {
    ...report,
    artifacts: list(report.artifacts).filter((artifact) => (
      applicabilityByPath.has(artifact.path) || artifactApplies(artifact, executionContract)
    )),
  }
  const activeReport = withCanonicalV3ScanArtifacts(filteredReport, scanned, executionContract)
  const notes = isObject(phaseNotes) ? phaseNotes : {}
  const panel = artifactPanel(activeReport, scanned, executionContract, applicabilityByPath)
  const completeness = completenessWithScanProjection(activeReport, panel)
  const projectedReport = { ...activeReport, completeness }
  const phaseErrors = buildPhaseErrors(projectedReport)
  const bytesByPath = new Map(panel.artifacts.map((artifact) => [artifact.path, artifact.bytes]))
  const indexes = {
    failuresByKey: groupBy(list(projectedReport.errors?.failed_stages), (row) => row.key),
    gateFailuresByKey: groupBy(list(projectedReport.errors?.gate_failures), (row) => row.key),
    artifactsByKey: artifactsByAttemptKey({ artifacts: panel.artifacts }, applicabilityByPath),
    llmByKey: groupBy(list(projectedReport.llm_calls).map((call) => llmRow(call, bytesByPath)), (row) => `${row.stage}::${row.attempt}`),
    invocationsByKey: new Map(list(projectedReport.invocations).map((row) => [row.key, row])),
    executionByKey: new Map(list(executionEvidence?.stages).map((row) => [row.key, row])),
    artifactScanComplete: panel.scan.complete === true,
  }

  const provenance = isObject(report.run?.provenance) ? report.run.provenance : {}
  const phases = list(projectedReport.stages).map((stage) => phaseRow({ stage, notes, phaseErrors, indexes, provenance }))
  const metrics = metricsWithScanProjection(metricRows(report.metrics), panel)
  // Absent is not damaged: every report written before this field existed
  // carries no `state_read_failure`, and reading that as a failure would paint
  // a red banner across every archived run on disk.
  const stateReadFailure = isObject(report.run?.state_read_failure) ? { ...report.run.state_read_failure } : null
  const health = {
    lines_total: count(report.trace_health?.lines_total),
    unparsable_lines: count(report.trace_health?.unparsable_lines),
    // Every entry is kept, whatever its shape — `list()` is not used here
    // because it drops non-objects, and dropping an entry from the one field
    // that records "the trace could not be written" is the failure this field
    // exists to report. A bare object is one record, not a list of none.
    write_failures: Array.isArray(report.trace_health?.write_failures)
      ? report.trace_health.write_failures.filter((entry) => entry !== null && entry !== undefined)
      : (isObject(report.trace_health?.write_failures) ? [report.trace_health.write_failures] : []),
  }
  const rawFindings = isObject(report.findings_summary) ? report.findings_summary : null
  const findingsSummary = rawFindings ? {
    schema_version: orNull(rawFindings.schema_version),
    total: count(rawFindings.total),
    consolidated_count: count(rawFindings.consolidated_count),
    attributed_count: count(rawFindings.attributed_count),
    ...(rawFindings.authoritative_input_status === undefined ? {} : {
      authoritative_input_status: orNull(rawFindings.authoritative_input_status),
    }),
    reconciliation_status: orNull(rawFindings.reconciliation_status),
    ...(rawFindings.reconciliation_errors === undefined ? {} : {
      reconciliation_errors: Array.isArray(rawFindings.reconciliation_errors)
        ? [...rawFindings.reconciliation_errors]
        : [],
    }),
    units: list(rawFindings.units).map((unit) => ({
      unit_id: orNull(unit.unit_id),
      unit_type: orNull(unit.unit_type),
      count: count(unit.count),
      finding_types: Array.isArray(unit.finding_types) ? [...unit.finding_types] : [],
      artifact_path: orNull(unit.artifact_path),
    })),
    evidence_paths: Array.isArray(rawFindings.evidence_paths) ? [...rawFindings.evidence_paths] : [],
  } : null

  return {
    schema_version: DASHBOARD_VIEW_SCHEMA_VERSION,
    execution_contract: isObject(executionContract) ? { ...executionContract } : null,
    runtime_evidence: {
      browser_connectivity: isObject(runtimeEvidence?.browserConnectivity) ? { ...runtimeEvidence.browserConnectivity } : null,
      inventory_reuse: isObject(runtimeEvidence?.inventoryReuse) ? { ...runtimeEvidence.inventoryReuse } : null,
      lane_accounts: isObject(runtimeEvidence?.laneAccounts) ? { ...runtimeEvidence.laneAccounts } : null,
    },
    generated_at: orNull(report.generated_at),
    run: {
      skill: orNull(report.run?.skill),
      feature: orNull(report.run?.feature),
      run_id: orNull(report.run?.run_id),
      run_key: orNull(report.run?.run_key),
      status: orNull(report.run?.status),
      state_read_failure: stateReadFailure,
      task_state_read_failure: isObject(report.run?.task_state_read_failure)
        ? { ...report.run.task_state_read_failure }
        : null,
      started_at: orNull(report.run?.started_at),
      finalized_at: orNull(report.run?.finalized_at),
      last_activity_at: orNull(report.run?.last_activity_at),
      fingerprint: orNull(report.run?.fingerprint),
      version: orNull(provenance.version_at_start),
      version_at_finalize: orNull(provenance.version_at_finalize),
      version_drifted: provenance.version_drifted === true,
      git_sha: orNull(provenance.git_sha),
      flags: Array.isArray(provenance.flags) ? [...provenance.flags] : [],
      flag_values: list(report.run?.flag_values).map((row) => ({ flag: orNull(row.flag), value: orNull(row.value) })),
      provisional: isObject(report.run?.provisional)
        ? {
          fired: report.run.provisional.fired === true,
          markers: list(report.run.provisional.markers).map((marker) => ({ ...marker })),
        }
        : { fired: false, markers: [] },
      priority_budget_diagnostic: isObject(report.run?.priority_budget_diagnostic)
        ? { ...report.run.priority_budget_diagnostic }
        : null,
      advisories: list(report.run?.advisories).map((advisory) => ({ ...advisory })),
      blocking_issues: list(report.run?.blocking_issues).map((issue) => ({ ...issue })),
      phase_state: isObject(report.run?.phase_state) ? {
        ...report.run.phase_state,
        terminal_trace: isObject(report.run.phase_state.terminal_trace)
          ? { ...report.run.phase_state.terminal_trace }
          : null,
      } : null,
      wiki_retrieval: isObject(report.run?.wiki_retrieval)
        ? {
          query_sources: list(report.run.wiki_retrieval.query_sources).map((row) => ({ ...row })),
          decisions: list(report.run.wiki_retrieval.decisions).map((row) => structuredClone(row)),
        }
        : null,
      wiki_generation: cloneWikiGeneration(report.run?.wiki_generation),
      feature_type: orNull(provenance.feature_type),
      legacy_reference: orNull(provenance.legacy_reference),
      routing_source: orNull(provenance.routing_source),
      evidence_reused_from: orNull(provenance.evidence_reused_from),
      evidence_reuse: isObject(provenance.evidence_reuse) ? { ...provenance.evidence_reuse } : null,
      experiment: isObject(provenance.experiment) ? { ...provenance.experiment } : null,
      operator_request: operatorRequestOf(provenance.operator_request, provenance.operator_request_capture),
    },
    headline: headlineOf({ phases, report: { ...report, completeness }, metrics, health, stateReadFailure }),
    phases,
    metrics,
    completeness,
    artifacts: panel.artifacts,
    findings_summary: findingsSummary,
    artifact_totals: artifactTotals(panel.artifacts),
    artifact_scan: panel.scan,
    llm_calls: list(report.llm_calls).map((call) => llmRow(call, bytesByPath)),
    trace_health: health,
  }
}

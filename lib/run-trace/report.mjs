// The run reducer — PURE (pinned by tests/tracePurity.test.mjs).
//
// One function over `(pipeline, trace, cost events, run.json)` producing the
// whole `run_report.json`. Purity is what lets the dashboard run it ON DEMAND
// against a LIVE run directory to render a partial report, and what makes
// "same input -> byte-identical output" a statement about the reducer rather
// than about the disk.
//
// TWO CLOCKS ARE PARAMETERS, not reads.
//   `generatedAt` stamps the report AND is the `now` the run-status staleness
//   window is measured against. One parameter, because they are the same instant
//   and two would let a report claim a status from a different moment than the
//   one it is dated.
//
// The composition is deliberately one-directional: stageExpectations is the
// single oracle, stageRollup and completeness both read it, and the metric
// extractors read the already-reduced views rather than the raw trace. Nothing
// re-walks the records a second time, so no two sections can disagree about
// what a stage or a call is.
import { buildArtifactLedger } from './artifactLedger.mjs'
import { checkCompleteness } from './completeness.mjs'
import { provenanceFingerprint } from './digest.mjs'
import { analyzeErrors } from './errorAnalysis.mjs'
import { foldInvocations } from './invocations.mjs'
import { CAPTURE_FIELD } from './operatorRequest.mjs'
import { foldLlmRecords, attachVerdicts } from './llm.mjs'
import { extractMetrics } from './metrics/index.mjs'
import { rollupStages, rollupUnits } from './stageRollup.mjs'
import { DEFAULT_STALENESS_MS, classifyRunStatus, latestActivityTs } from './status.mjs'
import { wikiGenerationOf } from './wikiGeneration.mjs'

/**
 * The report contract's version — and the rule for WHEN IT MOVES, which is the
 * rule for every `*_SCHEMA_VERSION` in this layer. The other six (trace, index,
 * annotation, eligibility, provenance, dashboard view) point here rather than
 * each answering it again.
 *
 * IT TRACKS BREAKING CHANGES ONLY.
 *
 * The occasion for writing this down: `run.state_read_failure` was added to
 * run_report.json in 0.15.70.0 without a bump. That was right — but it left the
 * number meaning "1" for two different shapes with no recorded reason, so the
 * next additive field faced the same question from scratch.
 *
 *   ADDITIVE — do NOT bump. A new field every existing consumer safely ignores,
 *     whose ABSENCE in an older record is not damage but "written before this
 *     existed". `state_read_failure` qualifies: it is read through `orNull` /
 *     `isObject` at every site, and dashboardViewModel.test.mjs pins that a
 *     report without it renders as healthy rather than as unreadable. Also
 *     additive: a new member of an OPEN set — another violation `type`, another
 *     metric id — which consumers pass through rather than switch on.
 *
 *   BREAKING — bump. Removing a field, renaming one, changing its type, or
 *     changing what an existing value MEANS. Also a new member of a set
 *     consumers branch on EXHAUSTIVELY (a fourth gate verdict beside pass /
 *     fail / not_yet_evaluated): a reader that has not been taught it will
 *     mis-file it rather than ignore it, which is the difference that matters.
 *
 * A bump is not a changelog entry and is not free: it has to arrive WITH a
 * compatibility read for records written at the old version, because run
 * directories from every past week are still on disk and still get reduced.
 * Spending that on an additive field would also destroy what the number is for
 * — a consumer seeing `2` could no longer tell "I must handle this differently"
 * from "one more optional field appeared".
 */
export const REPORT_SCHEMA_VERSION = 1

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const orNull = (value) => (value === undefined ? null : value)

const REDACTED_FLAG_VALUES = new Set(['--confluence-url', '--figma-url'])

function valueForFlag(flag, taskJson, runJson) {
  if (REDACTED_FLAG_VALUES.has(flag)) return '[redacted]'
  if (flag === '--as-of') return taskJson?.backtest?.as_of ?? null
  if (flag === '--exclude-defects') return taskJson?.backtest?.exclude_defects === true
  if (flag === '--feature-type') return runJson?.feature_type ?? taskJson?.feature_type ?? null
  if (flag === '--reuse-evidence-from') return runJson?.evidence_reused_from ?? null
  return true
}

// Provenance intentionally stores flag NAMES only. This projection restores
// values only from already-structured, explicitly safe state; it never parses
// FQPO_RUN_FLAGS or argv, whose URL values may carry credentials or tokens.
function flagValuesOf(runJson, taskJson) {
  return (Array.isArray(runJson?.flags) ? runJson.flags : []).map((flag) => ({
    flag,
    value: valueForFlag(flag, taskJson, runJson),
  }))
}

const TERMINAL_LIFECYCLES = new Set(['close', 'fail', 'skip'])

function latestTerminalTrace(traceRecords) {
  const terminal = rows(traceRecords).filter((record) => (
    record.kind === 'stage' && TERMINAL_LIFECYCLES.has(record.lifecycle)
  )).at(-1)
  return terminal ? {
    stage: orNull(terminal.stage),
    attempt: orNull(terminal.attempt),
    lifecycle: orNull(terminal.lifecycle),
    ts: orNull(terminal.ts),
    ...(terminal.error ? { error: terminal.error } : {}),
  } : null
}

function phaseStateOf(taskJson, traceRecords) {
  const terminal = latestTerminalTrace(traceRecords)
  const taskPhase = orNull(taskJson?.current_phase)
  const taskUpdated = Date.parse(String(taskJson?.updated_at ?? ''))
  const traceUpdated = Date.parse(String(terminal?.ts ?? ''))
  const traceIsNewer = terminal && (!Number.isFinite(taskUpdated) || (
    Number.isFinite(traceUpdated) && traceUpdated >= taskUpdated
  ))
  return {
    task_current_phase: taskPhase,
    effective_phase: traceIsNewer ? terminal.stage : taskPhase,
    source: traceIsNewer ? 'terminal_trace' : 'task_state',
    terminal_trace: terminal,
  }
}

// The report's provenance block is built from run.json ALONE, and S7 compares
// reports. Everything a cross-run view needs to stratify or to discount a run
// therefore has to be here — not merely somewhere in the run directory.
//
// feature_type / legacy_reference / capability_applicability / routing_source:
// the 2026-07-27 pilot could not distinguish a parity-port run from a new-surface
// one in its own report, even though task.json and the parity shard both knew.
// That is the backtest cohort's stratification axis.
//
// evidence_reused_from / evidence_reuse: a run that carried its Jira, design and
// Figma evidence forward has fewer dispatches and a smaller token total than one
// that fetched them. Unlabelled, the two look like the same experiment.
//
// operator_request: the run's own reason for existing, and until now the one
// thing no artifact recorded. Every derived field here — feature_type,
// requested families, research topics — is downstream of what the operator
// actually asked for, and a reader comparing two runs could see every
// derivation while never seeing the request they were derived from.
function provenanceOf(runJson) {
  return {
    operator_request: runJson?.operator_request ?? null,
    // Carried BESIDE the request, never folded into it: when the request is
    // absent, this is the run's own account of why, and "the file was there and
    // unreadable" must not reduce to the same nothing as "nobody passed the flag".
    // Null on every run made before the capture record existed, which the
    // dashboard reports as the older, generic reason.
    operator_request_capture: runJson?.[CAPTURE_FIELD] ?? null,
    version_at_start: orNull(runJson?.version_at_start),
    version_at_finalize: orNull(runJson?.version_at_finalize),
    version_drifted: runJson?.version_drifted === true,
    git_sha: orNull(runJson?.git_sha),
    flags: Array.isArray(runJson?.flags) ? [...runJson.flags] : [],
    feature_type: orNull(runJson?.feature_type),
    legacy_reference: orNull(runJson?.legacy_reference),
    capability_applicability: orNull(runJson?.capability_applicability),
    routing_source: orNull(runJson?.routing_source),
    evidence_reused_from: orNull(runJson?.evidence_reused_from),
    evidence_reuse: orNull(runJson?.evidence_reuse),
    experiment: experimentOf(runJson?.experiment),
  }
}

function experimentOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const experimentId = orNull(value.experiment_id)
  const armId = orNull(value.arm_id)
  if (!experimentId || !armId) return null
  return {
    experiment_id: experimentId,
    arm_id: armId,
    trial_id: orNull(value.trial_id),
    source_snapshot_sha256: orNull(value.source_snapshot_sha256),
    template_sha256: orNull(value.template_sha256),
    workflow_id: orNull(value.workflow_id),
    subagent_budget: Number.isInteger(value.subagent_budget) ? value.subagent_budget : null,
    subagent_calls_used: Number.isInteger(value.subagent_calls_used) ? value.subagent_calls_used : null,
  }
}

function normalizeHealth(traceHealth) {
  return {
    lines_total: Number(traceHealth?.linesTotal) || 0,
    unparsable_lines: Number(traceHealth?.unparsableLines) || 0,
    write_failures: rows(traceHealth?.writeFailures),
  }
}

function wikiRetrievalOf(runJson) {
  const querySources = rows(runJson?.wiki_query_sources).map((row) => ({
    source: orNull(row.source), text: orNull(row.text),
  }))
  const decisions = rows(runJson?.wiki_retrieval_decisions).map((row) => structuredClone(row))
  return querySources.length > 0 || decisions.length > 0 ? { query_sources: querySources, decisions } : null
}

function runHeader({ skill, feature, runId, runJson, taskJson, traceRecords, status, lastActivityAt, runStateReadFailure, taskStateReadFailure }) {
  const provenance = provenanceOf(runJson)
  const provisional = rows(taskJson?.provisional).map((marker) => ({ ...marker }))
  return {
    skill: orNull(skill),
    feature: orNull(feature),
    run_id: orNull(runId),
    run_key: orNull(runJson?.run_key),
    started_at: orNull(runJson?.started_at),
    updated_at: orNull(runJson?.updated_at),
    finalized_at: orNull(runJson?.finalized_at),
    status,
    // `{path, reason}` when run.json exists and could not be read; null when it
    // read fine or was legitimately absent. Every null field ABOVE this one is
    // read out of run.json, so this is what says whether they mean "not
    // recorded" or "could not look" — a distinction the report had no way to
    // express, which is precisely why the reducer used to drop the fact.
    state_read_failure: runStateReadFailure ? { ...runStateReadFailure } : null,
    task_state_read_failure: taskStateReadFailure ? { ...taskStateReadFailure } : null,
    provisional: { fired: provisional.length > 0, markers: provisional },
    flag_values: flagValuesOf(runJson, taskJson),
    priority_budget_diagnostic: orNull(runJson?.priority_budget_diagnostic ?? taskJson?.priority_budget_diagnostic),
    advisories: rows(runJson?.advisories).map((advisory) => ({ ...advisory })),
    blocking_issues: rows(runJson?.blocking_issues).map((issue) => ({ ...issue })),
    decision_chain: rows(runJson?.decision_chain).map((row) => ({ ...row })),
    phase_state: phaseStateOf(taskJson, traceRecords),
    wiki_retrieval: wikiRetrievalOf(runJson),
    wiki_generation: wikiGenerationOf(runJson),
    last_activity_at: lastActivityAt,
    provenance,
    fingerprint: provenanceFingerprint({
      version: provenance.version_at_start,
      gitSha: provenance.git_sha,
      flags: provenance.flags,
    }),
  }
}

/**
 * Pure: the complete `run_report.json` for one run.
 *
 * `traceHealth` comes from the READER (reportIo.mjs), not from the trace: how
 * many lines failed to parse is a fact about the file that the file's own
 * contents cannot state, and `writeFailures` is the sticky flag S2 writes into
 * run.json precisely so a dead trace channel can still report its own death.
 *
 * `runStateReadFailure` comes from the same reader and is the fact that
 * qualifies both of the above: run.json holds the sticky flag AND every field
 * the run status is derived from, so when it cannot be read `writeFailures` is
 * `[]` for want of anywhere to look and the status is not a measurement. Passed
 * separately from a null `runJson` because absent and unreadable are different
 * findings — collapsing them is what made a destroyed state file render as a
 * run that never started.
 */
export function buildRunReport({
  pipeline = [],
  traceRecords = [],
  costEvents = [],
  runJson = null,
  taskJson = null,
  findingsSummary = null,
  traceHealth = null,
  runStateReadFailure = null,
  taskStateReadFailure = null,
  skill = null,
  feature = null,
  runId = null,
  generatedAt = null,
  stalenessMs = DEFAULT_STALENESS_MS,
} = {}) {
  const trace = rows(traceRecords)
  const cost = rows(costEvents)

  const lastActivityAt = latestActivityTs([trace, cost])
  const status = classifyRunStatus({
    finalizedAt: runJson?.finalized_at ?? null,
    lastActivityAt,
    startedAt: runJson?.started_at ?? null,
    now: generatedAt,
    stalenessMs,
    stateUnreadable: Boolean(runStateReadFailure),
  })

  const stages = rollupStages({ pipeline, costEvents: cost, traceRecords: trace })
  // Empty array and never absent: a skill with no unit grain (qa-plan-orchestrator
  // today) must render an empty section rather than a missing one, or a reader
  // cannot tell "no units ran" from "this report predates units".
  const units = rollupUnits({ traceRecords: trace })
  const artifacts = buildArtifactLedger({ traceRecords: trace })
  const errors = analyzeErrors({ traceRecords: trace })
  const calls = attachVerdicts(foldLlmRecords(trace), trace.filter((record) => record.kind === 'gate'))
  const health = normalizeHealth(traceHealth)

  return {
    report_schema_version: REPORT_SCHEMA_VERSION,
    generated_at: generatedAt,
    run: runHeader({
      skill, feature, runId, runJson, taskJson, traceRecords: trace, status, lastActivityAt,
      runStateReadFailure, taskStateReadFailure,
    }),
    stages,
    units,
    artifacts,
    // Top-level and joined by <stage>::<attempt>, the same shape `artifacts`
    // and `llm_calls` already use. Folding it INTO stages would put it inside
    // the completeness oracle's own row set, where an absent invocation would
    // start to look like a claim about whether the stage ran.
    invocations: foldInvocations(trace),
    llm_calls: calls,
    errors,
    findings_summary: findingsSummary && typeof findingsSummary === 'object' && !Array.isArray(findingsSummary)
      ? { ...findingsSummary }
      : null,
    metrics: extractMetrics({ pipeline, costEvents: cost, traceRecords: trace, runJson, status, stages, artifacts, errors, calls }),
    completeness: checkCompleteness({
      pipeline, costEvents: cost, traceRecords: trace, status, traceHealth, runStateReadFailure,
    }),
    trace_health: health,
  }
}

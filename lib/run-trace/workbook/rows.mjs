// The cross-run phase workbook's row builders — PURE.
//
// One row per (skill, feature, run, phase) across BOTH skills, built from the
// durable records at <main-root>/runs/<skill>/<feature>/<run-id>.json. Those
// records are run_report.json VERBATIM, so this module reads the reducer's own
// output and invents nothing.
//
// THIS IS CODE, NOT AN AGENT (plan decision 9). CLAUDE.md's "agents generate
// structured reports" rule targets narrative documents; this is a data export,
// and a workbook whose numbers vary run to run cannot support the eval its
// reserved columns exist for. Nothing on this path may reach an LLM, and a test
// asserts it.
//
// THE `Phases` SHEET IS RESERVED-ROW-FIRST. Every phase of every indexed run
// gets a row whether or not it ran — a phase that never ran is precisely the
// thing an export built from events alone can never show, and it is the row an
// operator scanning for "what did this run skip" is looking for.
//
// Cells are SCALARS. A spreadsheet has no room for schema.mjs's
// `{ value, measurable, reason }`, so an unmeasurable field flattens to a null
// value plus a sibling `*_unmeasurable_reason` column. A bare blank would read
// as zero, which is the exact collapse `unmeasurable` exists to prevent.

export const SHEET_NAMES = Object.freeze(['Runs', 'Phases', 'Units', 'LLM', 'Errors', 'Artifacts'])

/**
 * Reserved, and always LAST on the Phases sheet.
 *
 * Per-phase eval is deliberately out of this plan: only the columns and the join
 * key are fixed now. Keeping them at the end means populating them later is an
 * append, not a reshape — a consumer keyed on column position does not break.
 */
export const EVAL_COLUMNS = Object.freeze(['eval_score', 'eval_verdict', 'eval_rubric', 'eval_run_id'])

const RUN_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'run_key', 'status', 'gate_verdict', 'gate_violations',
  'started_at', 'finalized_at', 'last_activity_at', 'generated_at',
  'version_at_start', 'version_at_finalize', 'version_drifted', 'git_sha', 'feature_type', 'fingerprint',
  'phases_total', 'phases_ran', 'units', 'llm_calls', 'artifacts', 'failed_stages',
  'trace_lines', 'trace_unparsable_lines', 'trace_write_failures',
])

const PHASE_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'phase_index', 'phase', 'gate', 'post_completion', 'ran', 'outcome',
  'attempts', 'opened_at', 'ended_at', 'duration_ms',
  'steps_ok', 'steps_failed', 'steps_skipped',
  'gates_pass', 'gates_fail', 'llm_calls', 'llm_without_output',
  'artifacts_declared_in', 'artifacts_declared_out', 'artifacts_missing_out',
  ...EVAL_COLUMNS,
])

const UNIT_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'stage', 'unit', 'attempt', 'generation',
  'steps_ok', 'steps_failed', 'steps_skipped',
  'agent_name', 'model', 'model_source', 'token_source',
  'tokens_input', 'tokens_output', 'tokens_cache_read', 'tokens_cache_creation',
  'tokens_unmeasurable_reason', 'duration_ms',
])

const LLM_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'stage', 'attempt', 'call_id', 'unit', 'lifecycle',
  'agent_name', 'model', 'model_source', 'token_source',
  'tokens_input', 'tokens_output', 'tokens_cache_read', 'tokens_cache_creation',
  'tokens_unmeasurable_reason', 'dispatched_ts', 'completed_ts', 'duration_ms',
  'manifest_path', 'prompt_path', 'output_path',
])

const ERROR_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'kind', 'stage', 'attempt', 'name', 'status', 'code', 'count', 'detail',
])

const ARTIFACT_COLUMNS = Object.freeze([
  'skill', 'feature', 'run_id', 'path', 'declared', 'present', 'missing', 'directions', 'bytes', 'sha256', 'touched_by',
])

const orNull = (value) => (value === undefined ? null : value)
const list = (value) => (Array.isArray(value) ? value : [])
const count = (value) => list(value).length

// A field that may carry `{ value, measurable, reason }`. `measured(null)` is a
// real answer and stays null with NO reason; `unmeasurable` keeps its reason.
function fieldValue(field) {
  if (field && typeof field === 'object' && 'measurable' in field) return orNull(field.value)
  return orNull(field)
}

function fieldReason(field) {
  return field && typeof field === 'object' && field.measurable === false ? orNull(field.reason) : null
}

function tokenCells(tokens) {
  const value = fieldValue(tokens)
  const at = (key) => (value && typeof value === 'object' ? orNull(value[key]) : null)
  return [at('input'), at('output'), at('cache_read'), at('cache_creation'), fieldReason(tokens)]
}

// The identity every row on every sheet leads with. A record that cannot supply
// it is DROPPED whole rather than contributing rows some sheets can key and
// others cannot — a half-present run is worse than an absent one, because it
// reads as a run that did less than it did.
function identityOf(report) {
  const run = report?.run
  const skill = run?.skill
  const feature = run?.feature
  const runId = run?.run_id
  if (!skill || !feature || !runId) return null
  return [skill, feature, runId]
}

function runRow(report, id) {
  const run = report.run
  const provenance = run.provenance ?? {}
  const health = report.trace_health ?? {}
  const stages = list(report.stages)
  return [
    ...id,
    orNull(run.run_key), orNull(run.status), orNull(report.completeness?.verdict), count(report.completeness?.violations),
    orNull(run.started_at), orNull(run.finalized_at), orNull(run.last_activity_at), orNull(report.generated_at),
    orNull(provenance.version_at_start), orNull(provenance.version_at_finalize), provenance.version_drifted === true,
    orNull(provenance.git_sha), orNull(provenance.feature_type), orNull(run.fingerprint),
    stages.length, stages.filter((stage) => stage.ran).length,
    count(report.units), count(report.llm_calls), count(report.artifacts), count(report.errors?.failed_stages),
    orNull(health.lines_total), orNull(health.unparsable_lines), count(health.write_failures),
  ]
}

// The phase row summarises the LAST attempt, for the reason stageRollup gives
// for the stage-level outcome: a phase that failed round 1 and closed round 2
// ended closed, and leading with the failure makes every recovered run read as
// broken. `attempts` carries the count so a reader can tell one round from three.
function phaseRow(stage, id) {
  const attempts = list(stage.attempts)
  const last = attempts[attempts.length - 1] ?? null
  const steps = last?.steps ?? {}
  const gates = last?.gates ?? {}
  const artifacts = last?.artifacts ?? {}
  const calls = last?.llm_calls ?? {}
  return [
    ...id,
    orNull(stage.index), orNull(stage.stage), orNull(stage.gate), stage.post_completion === true,
    stage.ran === true, orNull(stage.outcome), attempts.length,
    orNull(last?.opened_at), orNull(last?.ended_at), orNull(last?.duration_ms),
    orNull(steps.ok), orNull(steps.failed), orNull(steps.skipped),
    orNull(gates.pass), orNull(gates.fail), orNull(calls.total), orNull(calls.without_output),
    orNull(artifacts.declared_in), orNull(artifacts.declared_out), orNull(artifacts.missing_out),
    ...EVAL_COLUMNS.map(() => null),
  ]
}

function unitRow(unit, id) {
  const steps = unit.steps ?? {}
  const call = unit.llm ?? {}
  return [
    ...id,
    orNull(unit.stage), orNull(unit.unit), orNull(unit.attempt), orNull(unit.generation),
    orNull(steps.ok), orNull(steps.failed), orNull(steps.skipped),
    orNull(call.agent_name), fieldValue(call.model), orNull(call.model_source), orNull(call.token_source),
    ...tokenCells(call.tokens),
    orNull(call.duration_ms),
  ]
}

function llmRow(call, id) {
  return [
    ...id,
    orNull(call.stage), orNull(call.attempt), orNull(call.call_id), orNull(call.unit), orNull(call.lifecycle),
    orNull(call.agent_name), fieldValue(call.model), orNull(call.model_source), orNull(call.token_source),
    ...tokenCells(call.tokens),
    orNull(call.dispatched_ts), orNull(call.completed_ts), orNull(call.duration_ms),
    orNull(call.manifest_path), orNull(call.prompt_path), orNull(call.output_path),
  ]
}

// Four shapes, one sheet, distinguished by `kind` — a reader filtering the
// column sees one class at a time, and a reader who does not gets every error
// the run produced in one place instead of four.
function errorRows(report, id) {
  const errors = report.errors ?? {}
  return [
    ...list(errors.failed_stages).map((row) => [
      ...id, 'failed_stage', orNull(row.stage), orNull(row.attempt), null, 'failed', null, 1, orNull(row.error),
    ]),
    ...list(errors.gate_failures).map((row) => [
      ...id, 'gate_failure', orNull(row.stage), orNull(row.attempt), orNull(row.gate), 'fail', null,
      count(row.violations), list(row.violations).join('; ') || null,
    ]),
    ...list(errors.steps_by_path).map((row) => [
      ...id, 'step', list(row.stages).join('; ') || null, null, orNull(row.step), orNull(row.status),
      orNull(row.outcome_code), orNull(row.count), orNull(row.sample_reason),
    ]),
    ...list(report.completeness?.violations).map((row) => [
      ...id, 'completeness_violation', orNull(row.stage), orNull(row.attempt), orNull(row.gate), null,
      orNull(row.type), 1, orNull(row.detail),
    ]),
  ]
}

function artifactRow(artifact, id) {
  return [
    ...id,
    orNull(artifact.path), artifact.declared === true, orNull(artifact.present), artifact.missing === true,
    list(artifact.directions).join('; ') || null, orNull(artifact.bytes), orNull(artifact.sha256),
    list(artifact.touched_by).map((touch) => touch.key).join('; ') || null,
  ]
}

// Input order is whatever the filesystem walk produced, and a workbook that
// reorders itself between two identical exports cannot be diffed.
function sortedRecords(records) {
  return list(records)
    .map((report) => ({ report, id: identityOf(report) }))
    .filter((entry) => entry.id !== null)
    .sort((left, right) => (
      left.id[0].localeCompare(right.id[0])
      || left.id[1].localeCompare(right.id[1])
      || left.id[2].localeCompare(right.id[2])
    ))
}

/** Pure: `{ sheets: [{ name, columns, rows }] }` for every indexed run. */
export function buildWorkbook(records = []) {
  const indexed = sortedRecords(records)
  const collect = (build) => indexed.flatMap(({ report, id }) => build(report, id))

  return {
    sheets: [
      { name: 'Runs', columns: [...RUN_COLUMNS], rows: collect((report, id) => [runRow(report, id)]) },
      { name: 'Phases', columns: [...PHASE_COLUMNS], rows: collect((report, id) => list(report.stages).map((stage) => phaseRow(stage, id))) },
      { name: 'Units', columns: [...UNIT_COLUMNS], rows: collect((report, id) => list(report.units).map((unit) => unitRow(unit, id))) },
      { name: 'LLM', columns: [...LLM_COLUMNS], rows: collect((report, id) => list(report.llm_calls).map((call) => llmRow(call, id))) },
      { name: 'Errors', columns: [...ERROR_COLUMNS], rows: collect(errorRows) },
      { name: 'Artifacts', columns: [...ARTIFACT_COLUMNS], rows: collect((report, id) => list(report.artifacts).map((artifact) => artifactRow(artifact, id))) },
    ],
  }
}

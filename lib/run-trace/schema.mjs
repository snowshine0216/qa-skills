// Trace record contract — PURE. No I/O, no clock, no env (pinned by
// tests/tracePurity.test.mjs).
//
// One append-only JSONL per run, because each phase is its own OS process
// (run.sh loops run_phase -> node runPhase.mjs) and there is no shared
// in-memory tracer to hold a record set. Every writer therefore has to agree on
// the shape without coordinating, which is what this module is.
//
// The taxonomy is CLOSED (plan decision 15). Adding a kind is cheap; renaming
// one after data has accrued needs a migration of every run on disk, so the set
// is pinned by a test rather than left to convention.
//
//   stage       a phase opening, closing, failing or being skipped
//   step        a NAMED, independently-failing sub-call inside a phase
//   io          a file a phase declared it would read or write, and whether it landed
//   llm         the manifest/prompt/output triple that is unlinked on disk today
//   gate        a validator or completeness verdict
//   invocation  WHAT THE STAGE WAS CALLED WITH — the resolved parameters, the
//               entry point, and the agent prompts it is about to dispatch
//
// `invocation` is the sixth, added because "inputs" was answered only in files
// and only for the six phases that happened to have a prerequisite table. A
// phase's real inputs are its arguments as much as its reads, and a stage whose
// arguments are unrecorded cannot be reproduced from its own trace. It is a NEW
// kind rather than extra fields on `stage` precisely because every existing
// reader already matches `stage` rows: widening a shape a reader matches is how
// that reader silently starts seeing something else.
//
// `unmeasurable` is the other load-bearing idea. Every stage and step row on the
// dashboard is RESERVED whether or not it has data; a field with no source
// renders as unmeasurable CARRYING A REASON, never as a blank and never as a
// guess. The accumulated reasons are a visible instrumentation-gap backlog — the
// tool says what it cannot yet see, so gaps get closed deliberately instead of
// being mistaken for absence of a problem.

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const TRACE_SCHEMA_VERSION = 1

export const RECORD_KINDS = Object.freeze(['stage', 'step', 'io', 'llm', 'gate', 'invocation'])

// Same four verbs as lib/cost-tracker/lifecycle.mjs. Trace stage rows and
// cost_events.jsonl rows must describe a phase the same way, or the S6
// completeness gate cannot cross-check one against the other.
export const STAGE_LIFECYCLES = Object.freeze(['open', 'close', 'fail', 'skip'])
export const STEP_STATUSES = Object.freeze(['ok', 'failed', 'skipped', 'halted'])
export const IO_DIRECTIONS = Object.freeze(['in', 'out'])
export const GATE_VERDICTS = Object.freeze(['pass', 'fail', 'not_yet_evaluated'])

const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

/**
 * Pure: the `{ value, measurable, reason }` shape for a field this pipeline
 * structurally cannot source. The reason is REQUIRED — an unexplained gap is
 * indistinguishable from the silent absence this whole plan exists to remove.
 */
export function unmeasurable(reason) {
  const text = String(reason ?? '').trim()
  if (!text) {
    throw new Error(
      'UNMEASURABLE_WITHOUT_REASON: an unmeasurable field needs a non-empty reason saying why it cannot be measured',
    )
  }
  return { value: null, measurable: false, reason: text }
}

/**
 * Pure: the same shape for a field that WAS sourced. `measured(null)` is a real
 * and important state — the confluence fetcher ran and produced null. That is a
 * fact about the run, not a hole in the instrumentation, and the two must never
 * collapse into one another.
 */
export function measured(value) {
  return { value, measurable: true, reason: null }
}

export function isUnmeasurable(field) {
  return Boolean(field) && typeof field === 'object' && field.measurable === false
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== ''
}

function checkEnvelope(record) {
  const errors = []
  if (record.schema_version !== TRACE_SCHEMA_VERSION) {
    errors.push(`schema_version must be ${TRACE_SCHEMA_VERSION}, got ${JSON.stringify(record.schema_version)}`)
  }
  if (!RECORD_KINDS.includes(record.kind)) {
    errors.push(`kind must be one of ${RECORD_KINDS.join('|')}, got ${JSON.stringify(record.kind)}`)
  }
  if (!isNonEmptyString(record.ts) || !ISO_8601_RE.test(record.ts)) {
    errors.push(`ts must be an ISO-8601 timestamp, got ${JSON.stringify(record.ts)}`)
  }
  if (!isNonEmptyString(record.stage)) {
    errors.push(`stage must be a non-empty phase id, got ${JSON.stringify(record.stage)}`)
  }
  if (!Number.isInteger(record.attempt) || record.attempt < 1) {
    errors.push(`attempt must be a positive integer, got ${JSON.stringify(record.attempt)}`)
  }
  return errors
}

function checkStage(record) {
  return STAGE_LIFECYCLES.includes(record.lifecycle)
    ? []
    : [`lifecycle must be one of ${STAGE_LIFECYCLES.join('|')}, got ${JSON.stringify(record.lifecycle)}`]
}

function checkStep(record) {
  const errors = []
  if (!isNonEmptyString(record.name)) errors.push(`name must be a non-empty step name, got ${JSON.stringify(record.name)}`)
  if (!STEP_STATUSES.includes(record.status)) {
    errors.push(`status must be one of ${STEP_STATUSES.join('|')}, got ${JSON.stringify(record.status)}`)
  }
  // A step that did not succeed has to say why, or the row is a shrug: it
  // reproduces the empty `catch {}` on disk instead of replacing it.
  if ((record.status === 'failed' || record.status === 'skipped' || record.status === 'halted')
    && !isNonEmptyString(record.reason)) {
    errors.push(`reason is required when status is ${record.status}`)
  }
  return errors
}

function checkIo(record) {
  const errors = []
  if (!IO_DIRECTIONS.includes(record.direction)) {
    errors.push(`direction must be one of ${IO_DIRECTIONS.join('|')}, got ${JSON.stringify(record.direction)}`)
  }
  if (!isNonEmptyString(record.path)) errors.push(`path must be a non-empty path, got ${JSON.stringify(record.path)}`)
  return errors
}

function checkLlm(record) {
  return isNonEmptyString(record.call_id) ? [] : [`call_id must be a non-empty id, got ${JSON.stringify(record.call_id)}`]
}

function checkGate(record) {
  const errors = []
  if (!isNonEmptyString(record.gate)) errors.push(`gate must be a non-empty gate name, got ${JSON.stringify(record.gate)}`)
  if (!GATE_VERDICTS.includes(record.verdict)) {
    errors.push(`verdict must be one of ${GATE_VERDICTS.join('|')}, got ${JSON.stringify(record.verdict)}`)
  }
  return errors
}

// `params` must be a PLAIN OBJECT, checked rather than assumed. An array, a
// string or a null renders as an empty parameter table — indistinguishable on
// screen from a stage that genuinely took no arguments, which is the exact
// collapse between "nothing here" and "nobody looked" this schema exists to
// prevent. An empty object is legitimate and stays legal: it says the stage was
// called with no allowlisted parameters, which is an answer.
function checkInvocation(record) {
  const errors = []
  if (!isNonEmptyString(record.entry)) {
    errors.push(`entry must name what was invoked, got ${JSON.stringify(record.entry)}`)
  }
  if (!record.params || typeof record.params !== 'object' || Array.isArray(record.params)) {
    errors.push(`params must be a plain object, got ${JSON.stringify(record.params) ?? typeof record.params}`)
  }
  return errors
}

const PER_KIND_CHECKS = {
  stage: checkStage,
  step: checkStep,
  io: checkIo,
  llm: checkLlm,
  gate: checkGate,
  invocation: checkInvocation,
}

/**
 * Pure: every problem with `record`, as an array of human-readable strings.
 * Empty array means valid.
 *
 * Returns rather than throws, and never throws itself, because the only caller
 * that matters is the writer — and the writer's contract is that a malformed
 * record degrades to a reported warning, never to a broken run.
 */
export function validateRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return [`record must be a plain object, got ${JSON.stringify(record) ?? typeof record}`]
  }
  const errors = checkEnvelope(record)
  const perKind = PER_KIND_CHECKS[record.kind]
  return perKind ? [...errors, ...perKind(record)] : errors
}

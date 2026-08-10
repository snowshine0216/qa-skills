// Trace record builders — PURE. Input in, record out. The timestamp is a
// PARAMETER, exactly as it is in lib/cost-tracker/index.mjs's builders: that is
// what lets the reducer's "same input -> byte-identical output" test mean
// something, and what keeps these testable without freezing a clock.
//
// Attempt normalization is imported from lib/cost-tracker/lifecycle.mjs rather
// than reimplemented. That import is load-bearing, not tidiness: the S6
// completeness gate takes its expectations from PHASE_ORDER x cost_events.jsonl
// and NEVER from trace.jsonl — a gate that asks the trace what the trace should
// contain cannot distinguish a lost write from a stage that never ran. The
// cross-check only holds if both files agree on what a (stage, attempt) key is.
import { keyOf, normalizeAttempt } from '../cost-tracker/lifecycle.mjs'
import { TRACE_SCHEMA_VERSION, unmeasurable } from './schema.mjs'

function orNull(value) {
  const text = String(value ?? '').trim()
  return text || null
}

// A field that may legitimately carry schema.mjs's { value, measurable, reason }
// shape instead of a scalar. Running such an object through orNull would
// stringify it to "[object Object]" — a truthy string that then reads as a real
// measurement, which is precisely the collapse `unmeasurable` exists to prevent.
function scalarOrField(value) {
  return typeof value === 'string' ? orNull(value) : (value ?? null)
}

function envelope({ runId, stage, attempt, timestamp }, kind) {
  return {
    schema_version: TRACE_SCHEMA_VERSION,
    kind,
    ts: timestamp,
    run_id: orNull(runId),
    stage,
    attempt: normalizeAttempt(attempt),
  }
}

/** Pure: the `<stage>::<attempt>` key this record joins cost_events.jsonl on. */
export function recordKeyOf(record) {
  return keyOf(record?.stage, record?.attempt)
}

export function buildStageRecord({ runId, stage, attempt, timestamp, lifecycle, reason, error } = {}) {
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'stage'),
    lifecycle,
    reason: orNull(reason),
    error: orNull(error),
  }
}

export function buildStepRecord({ runId, stage, attempt, timestamp, name, status, reason, durationMs } = {}) {
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'step'),
    name,
    status,
    reason: orNull(reason),
    duration_ms: Number.isFinite(durationMs) ? durationMs : null,
  }
}

// `bytes: 0` is a real empty file; `bytes: null` is "nobody looked". Collapsing
// the two is exactly how a missing artifact renders as a legitimately empty one,
// so an unsourced field defaults to null and never to zero.
// `relocatedTo` is the one thing that distinguishes a declared output that MOVED
// from one that was lost. Every rejected validation round renames its output to a
// `.rejected-<ts>` sibling on purpose; without this the completeness gate reported
// each of those as a broken promise, which is how the 2026-07-27 pilot's two
// correctly-archived rounds became two false violations.
//
// Recorded as a path rather than a boolean so the trace says WHERE it went — a
// reader chasing a missing artifact needs the new name, not just reassurance.
export function buildIoRecord({
  runId, stage, attempt, timestamp, direction, path, sha256, bytes, declared, present, relocatedTo,
  artifactState, applicabilityReason, activationCondition, impact,
} = {}) {
  const applicability = artifactState ? {
    artifact_state: orNull(artifactState),
    applicability_reason: orNull(applicabilityReason),
    activation_condition: orNull(activationCondition),
    impact: orNull(impact),
  } : {}
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'io'),
    direction,
    path,
    sha256: orNull(sha256),
    bytes: Number.isFinite(bytes) ? bytes : null,
    declared: declared === true,
    present: typeof present === 'boolean' ? present : null,
    relocated_to: orNull(relocatedTo),
    ...applicability,
  }
}

// The LLM call happens OUTSIDE node: node emits SPAWN_MANIFEST and exits, the
// agent dispatches the subagent, --resume re-enters a fresh process. Node can
// bracket the call but cannot observe inside it. stop_reason and internal retry
// count are therefore not missing hooks — they are unobservable from here, and
// the record says so rather than leaving a blank a reader would fill in.
// Plan decision 7: no subagent receipts. Model comes from code (S5's registry).
const UNOBSERVABLE_FROM_NODE =
  'the subagent runs outside this process; node brackets the call but cannot observe inside it'

//
// `lifecycle` brackets the boundary: the process that writes the manifest
// records `dispatched`, the resumed process that finds the output records
// `completed`. Two rows, one call_id, folded back into one record by
// llm.mjs — the same shape cost_events.jsonl already uses for a stage, and
// the only shape an append-only file can express across two processes.
export function buildLlmRecord({
  runId, stage, attempt, timestamp, callId, agentId, agentName, model, modelSource, runtime, lifecycle,
  manifestPath, manifestDigest, promptPath, outputPath, tokens, tokenSource, verdict, reason, receiptRequired, receiptStatus,
} = {}) {
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'llm'),
    call_id: callId,
    agent_id: orNull(agentId),
    lifecycle: orNull(lifecycle),
    reason: orNull(reason),
    agent_name: orNull(agentName),
    model: model ?? unmeasurable('no agentName on the manifest and no declared model to derive one from'),
    model_source: orNull(modelSource),
    runtime: orNull(runtime),
    receipt_required: typeof receiptRequired === 'boolean' ? receiptRequired : null,
    receipt_status: orNull(receiptStatus),
    manifest_path: orNull(manifestPath),
    manifest_digest: orNull(manifestDigest),
    prompt_path: orNull(promptPath),
    output_path: orNull(outputPath),
    tokens: tokens ?? null,
    token_source: orNull(tokenSource),
    verdict: scalarOrField(verdict),
    stop_reason: unmeasurable(UNOBSERVABLE_FROM_NODE),
    retry_count: unmeasurable(UNOBSERVABLE_FROM_NODE),
  }
}

// What a stage was CALLED WITH. The counterpart to buildIoRecord: that one says
// which files a stage promised to touch, this one says which arguments produced
// those promises.
//
// `params` is built by an ALLOWLIST in the calling skill, never by sweeping an
// options object. A denylist leaks the first secret nobody thought of, and a
// trace is append-only — a token written into it once is written forever.
//
// `prompt_paths` and `manifest_path` are duplicated here from the llm records
// on purpose. The llm record is written when the call is DISPATCHED, which for
// a stage that never got that far does not exist; the invocation record is
// written at open. A reader asking "what was this stage given" gets an answer
// from a stage that died before dispatching anything.
export function buildInvocationRecord({
  runId, stage, attempt, timestamp, entry, params, promptPaths, manifestPath,
} = {}) {
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'invocation'),
    entry,
    // Copied, not referenced: a record handed to an append-only writer must not
    // alias a live options object the caller keeps mutating after the write.
    params: params && typeof params === 'object' && !Array.isArray(params) ? { ...params } : params,
    prompt_paths: Array.isArray(promptPaths) ? promptPaths.map((path) => orNull(path)).filter(Boolean) : [],
    manifest_path: orNull(manifestPath),
  }
}

export function buildGateRecord({ runId, stage, attempt, timestamp, gate, verdict, violations } = {}) {
  return {
    ...envelope({ runId, stage, attempt, timestamp }, 'gate'),
    gate,
    verdict,
    violations: Array.isArray(violations) ? [...violations] : [],
  }
}

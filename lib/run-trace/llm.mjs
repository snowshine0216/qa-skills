// LLM call records and their cross-process fold — PURE (pinned by
// tests/tracePurity.test.mjs).
//
// THE CALL HAPPENS OUTSIDE NODE. Node writes a spawn manifest and exits; the
// agent dispatches the subagent; `--resume` re-enters a FRESH PROCESS which
// finds the output already on disk. So one call has two ends, written by two
// different OS processes, into an append-only file that neither can rewrite.
//
// The only shape that expresses this is the one cost_events.jsonl already uses
// for a stage: two rows sharing a key, folded by the reader. The key is
// `call_id`, derived ONLY from what both processes hold — stage, attempt, agent
// label, output BASENAME — which is exactly runSingleAgent's own argument list
// on either side. (Basename, not path: S0 migrated flat feature dirs into
// runs/<run-id>/ and pre-migration manifests still hold absolute paths to the
// old location; one artifact under two spellings is one call.) foldLlmRecords
// yields ONE record per call; a dispatch with no completion yields one record
// saying so, which is the S6 completeness check "LLM calls with no output".
import { basename } from 'node:path'
import { dispatchOf } from '../dispatchEnvelope.mjs'
import { normalizeAttempt, keyOf } from '../cost-tracker/lifecycle.mjs'
import { estimateTokensFromText } from '../cost-tracker/tokenEstimator.mjs'
import { parseUsageBlock, parseAgentUsageBlock, parseUsageSidecar, tokensAllZero } from '../cost-tracker/usageParsers.mjs'
import { buildLlmRecord } from './events.mjs'
import { measured, unmeasurable } from './schema.mjs'

/**
 * Deliberately DISJOINT from schema.mjs's STAGE_LIFECYCLES: `open`/`close` on a
 * stage and `dispatched`/`completed` on a call are different events, and a
 * shared vocabulary would let a reducer bucket them together by accident. Not
 * validated by schema.mjs — `call_id` is the only llm field validateRecord
 * checks, and widening the validator means migrating every record already on
 * disk — so the vocabulary is enforced here, at the builders, instead.
 */
export const LLM_LIFECYCLES = Object.freeze(['dispatched', 'completed', 'failed'])

const PROMPT_SIDECAR_SUFFIX = '.prompt.txt'
const USAGE_SIDECAR_SUFFIX = '.usage.json'

const NO_COMPLETION = 'the call has a dispatch record and no completion record: node emitted the ' +
  'manifest and exited, and no resumed process ever observed an output for it'
const VERDICT_ELSEWHERE = 'post-validation runs after the spawn returns, so no verdict exists when ' +
  'the completion row is written; the gate record for the same <stage>::<attempt> carries it'
const NO_OUTPUT_TEXT = 'the output artifact could not be read, so no token count was sourced from it'

/** Pure: the id both processes independently compute for the same call. */
export function deriveCallId({ stage, attempt, agentId, outputPath } = {}) {
  return `${keyOf(stage, normalizeAttempt(attempt))}::${agentId}::${basename(String(outputPath ?? ''))}`
}

/** Pure: the `.prompt.txt` sidecar spawnAgents writes beside a planned output. */
export function promptSidecarPath(outputPath) {
  return `${outputPath}${PROMPT_SIDECAR_SUFFIX}`
}

export function usageSidecarPath(outputPath) {
  return `${outputPath}${USAGE_SIDECAR_SUFFIX}`
}

function callFromRequest(request, { stage, attempt }) {
  const envelope = dispatchOf(request)
  const args = envelope.args
  const outputPath = args?.output_file
  const agentId = args?.label
  if (!outputPath || !agentId) return null
  return {
    callId: deriveCallId({ stage, attempt, agentId, outputPath }),
    agentId,
    agentName: envelope.agentName ?? null,
    outputPath,
    promptPath: promptSidecarPath(outputPath),
  }
}

/**
 * Pure: one call descriptor per manifest request. Never throws — a manifest
 * this cannot read yields no calls rather than breaking a reducer mid-file.
 */
export function llmCallsFromManifest(manifest, { stage, attempt } = {}) {
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  return requests.map((request) => callFromRequest(request, { stage, attempt })).filter(Boolean)
}

// A `## Usage` block reporting every counter as 0 is not a measurement of zero —
// it is a subagent that failed to capture its usage, and BCIN-8194's real
// phase4a output is exactly that. The cost tracker already draws this line
// (tokensAllZero -> estimator); the trace draws it with the same function, or
// one channel says a call cost 0 tokens while the other says 1369.
function reportedTokens(outputText) {
  const parsed = [parseUsageBlock(outputText), parseAgentUsageBlock(outputText)]
  return parsed.find((tokens) => tokens && !tokensAllZero(tokens)) ?? null
}

function structuredUsage(usageSidecarText) {
  if (typeof usageSidecarText !== 'string') return null
  let document
  try { document = JSON.parse(usageSidecarText) } catch { return null }
  if (document?.schema_version !== 1 || !['exact', 'estimated'].includes(document?.source)) return null
  const tokens = parseUsageSidecar(usageSidecarText)
  return tokens && !tokensAllZero(tokens) ? { tokens, source: document.source } : null
}

/**
 * Pure: `{ tokens, tokenSource }` for one call, from the artifacts it left.
 * `tokens` is `measured(...)` or `unmeasurable(reason)`, never a bare number and
 * never zero-by-default: a count of 0 is a claim about the call, "nobody looked"
 * is a claim about the instrumentation, and the two must not collapse.
 */
export function classifyTokens({ outputText, promptText, usageSidecarText } = {}) {
  const structured = structuredUsage(usageSidecarText)
  if (structured) return { tokens: measured(structured.tokens), tokenSource: structured.source }
  if (typeof outputText !== 'string') {
    return { tokens: unmeasurable(NO_OUTPUT_TEXT), tokenSource: null }
  }
  const reported = reportedTokens(outputText)
  if (reported) return { tokens: measured(reported), tokenSource: 'reported' }

  const output = estimateTokensFromText(outputText, { role: 'output' })
  const input = typeof promptText === 'string'
    ? estimateTokensFromText(promptText, { role: 'input' }).input
    : 0
  return { tokens: measured({ ...output, input }), tokenSource: 'estimated' }
}

export function buildUsageSidecarDocument({ tokens, tokenSource } = {}) {
  if (!tokens?.measurable || !tokens.value) return null
  const value = tokens.value
  return {
    schema_version: 1,
    source: tokenSource === 'estimated' ? 'estimated' : 'exact',
    input_tokens: Number(value.input || 0),
    output_tokens: Number(value.output || 0),
    cache_read_tokens: Number(value.cache_read || 0),
    cache_creation_tokens: Number(value.cache_creation || 0),
  }
}

/**
 * Pure: the half written by the process that emits the manifest and exits. It
 * carries the PLANNED `output_path` — the manifest's own `output_file`, a fact
 * the dispatch knows — and expresses "nothing came back yet" through
 * `lifecycle` and an unmeasurable `tokens`. Nulling the path would throw away
 * the one thing a later sweep needs to find out whether the artifact landed.
 */
export function buildLlmDispatch(call) {
  return buildLlmRecord({
    ...call,
    lifecycle: 'dispatched',
    tokens: unmeasurable(NO_COMPLETION),
    tokenSource: null,
    verdict: unmeasurable(VERDICT_ELSEWHERE),
  })
}

/** Pure: the half written by the resumed process that finds the output on disk. */
export function buildLlmCompletion(call) {
  return buildLlmRecord({
    ...call,
    lifecycle: LLM_LIFECYCLES.includes(call?.lifecycle) ? call.lifecycle : 'completed',
    verdict: unmeasurable(VERDICT_ELSEWHERE),
  })
}

// The FIRST half seeds the shape wholesale — nulls included, so a call that
// never completed still carries `output_path: null` rather than silently
// lacking the field. Every later half then wins per-key unless its value is
// absent, which fills the output in without letting a null erase a fact the
// dispatch already established.
function mergeHalf(folded, record) {
  if (!folded) return { ...record }
  const merged = { ...folded }
  for (const [key, value] of Object.entries(record)) {
    if (key === 'receipt_required') continue
    if (value !== null && value !== undefined) merged[key] = value
  }
  if (Object.hasOwn(folded, 'receipt_required') || Object.hasOwn(record, 'receipt_required')) {
    const values = [folded.receipt_required, record.receipt_required]
    merged.receipt_required = values.includes(true) ? true : values.includes(null) ? null : false
  }
  return merged
}

function normalizedHalf(state, record) {
  return typeof record?.model === 'string'
    ? { ...record, model: measured(record.model) }
    : record
}

function elapsedMs(from, to) {
  const start = Date.parse(String(from ?? ''))
  const end = Date.parse(String(to ?? ''))
  return Number.isFinite(start) && Number.isFinite(end) ? end - start : null
}

function finish(state) {
  const terminal = state.halves.filter((half) => half !== 'dispatched')
  const envelopeDuration = elapsedMs(state.dispatchedTs, state.completedTs)
  return {
    ...state.record,
    // The dispatch names the prompt that was actually sent. A completion may
    // observe a promoted output path and derive a master-level sidecar that was
    // never written; that later output path stays authoritative without
    // replacing the real attempt prompt.
    prompt_path: state.dispatchedPromptPath ?? state.record.prompt_path,
    lifecycle: terminal[terminal.length - 1] ?? 'dispatched',
    halves: state.halves,
    dispatched_ts: state.dispatchedTs,
    completed_ts: state.completedTs,
    duration_ms: envelopeDuration ?? (Number.isFinite(state.record.duration_ms) ? state.record.duration_ms : null),
  }
}

function absorb(state, record) {
  const normalized = normalizedHalf(state, record)
  const half = normalized.lifecycle
  return {
    record: mergeHalf(state?.record, normalized),
    halves: state && state.halves.includes(half) ? state.halves : [...(state?.halves ?? []), half],
    dispatchedTs: half === 'dispatched' ? normalized.ts : (state?.dispatchedTs ?? null),
    dispatchedPromptPath: half === 'dispatched'
      ? (normalized.prompt_path ?? state?.dispatchedPromptPath ?? null)
      : (state?.dispatchedPromptPath ?? null),
    completedTs: half === 'dispatched' ? (state?.completedTs ?? null) : normalized.ts,
  }
}

/**
 * Pure: one record per call_id, in first-seen order. Idempotent over a repeated
 * completion, because a cached-output resume re-enters runSingleAgent for a call
 * that already finished — every post-validation round of one phase does it.
 */
export function foldLlmRecords(records = []) {
  const byCall = new Map()
  for (const record of Array.isArray(records) ? records : []) {
    if (record?.kind !== 'llm' || !record.call_id) continue
    byCall.set(record.call_id, absorb(byCall.get(record.call_id), record))
  }
  return [...byCall.values()].map(finish)
}

/**
 * Pure: fill each folded call's `verdict` from the gate record covering the same
 * `<stage>::<attempt>`. Last gate for a key wins — a re-validated round
 * supersedes the one that sent it back.
 */
export function attachVerdicts(folded = [], gateRecords = []) {
  const verdicts = new Map()
  for (const gate of Array.isArray(gateRecords) ? gateRecords : []) {
    if (gate?.kind === 'gate' && gate.verdict) verdicts.set(keyOf(gate.stage, gate.attempt), gate.verdict)
  }
  return folded.map((call) => {
    const verdict = verdicts.get(keyOf(call.stage, call.attempt))
    return verdict ? { ...call, verdict: measured(verdict) } : call
  })
}

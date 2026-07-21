// Eval-report shaping (Batch 4 extraction from run-eval-orchestrator.mjs). Turns raw case
// runner payloads into the eval-harness report shape (stages/gates/metrics), decides which
// runtime is authoritative for the reported eval_model, and computes the dispatch-spread
// warning used to flag serial (non-parallel) subagent fan-out.
import { readFile } from 'node:fs/promises'
import { aggregateBatchMetrics, aggregateCaseMetrics } from '../../../../../lib/eval-harness/metrics.mjs'
import { isPresentString, CASE_STAGE_ID, CASE_RUNNER_AGENT_PATH, DEFAULT_PARALLEL_DISPATCH_THRESHOLD_MS, nowRunId } from './evalOrchestratorPaths.mjs'

// Carried forward verbatim from run-eval-orchestrator.mjs: unreferenced there too (grep finds
// only this definition, no call sites) — not removed here since dead-code removal is a
// behavior-adjacent decision this structural batch does not make inline (see discovered-defects.md
// D3 for the same principle applied to an unreachable branch elsewhere in this decomposition).
function zeroTokens() {
  return {
    input: 0,
    output: 0,
    total: 0,
    cache_read: 0,
    cache_creation: 0,
  }
}

export function stripJsonFences(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
}

export async function readConfiguredEvalModel(agentPath = CASE_RUNNER_AGENT_PATH) {
  try {
    const raw = await readFile(agentPath, 'utf8')
    return raw.match(/^model:\s*(.+)$/m)?.[1]?.trim() ?? null
  } catch {
    return null
  }
}

export function resolveEvalAuthority(env = process.env, { configuredEvalModel = null, settledModels = [] } = {}) {
  const runtime = String(env.SUBAGENT_RUNTIME || 'copilot').trim() || 'copilot'
  const override = String(env.EVAL_MODEL || '').trim()
  if (override) {
    return {
      authoritative: runtime === 'claude',
      eval_model: override,
      eval_model_source: 'env-override',
    }
  }
  if (runtime === 'copilot') {
    return {
      authoritative: false,
      eval_model: configuredEvalModel,
      eval_model_source: 'configured-only',
    }
  }
  const observedModel = settledModels.find((model) => isPresentString(model)) ?? null
  return {
    authoritative: runtime === 'claude',
    eval_model: observedModel,
    eval_model_source: observedModel ? 'observed-runtime' : 'unknown',
  }
}

function normalizeEvaluation(payload, phaseId) {
  if (payload?.evaluation) return payload.evaluation
  return {
    phaseId,
    validators: [],
    quantitative: null,
    artifact_paths: [],
    notes: payload?.error ? [payload.error] : [],
  }
}

function buildStageFromPayload(payload, phaseId) {
  const stage = {
    stageId: CASE_STAGE_ID,
    round: 1,
    ok: Boolean(payload?.ok),
    durationMs: payload?.durationMs ?? null,
    guardrails: payload?.guardrails ?? [],
    judge: payload?.judge ?? null,
    evaluation: normalizeEvaluation(payload, phaseId),
    retryable: false,
    maxRounds: 1,
  }
  if (payload?.tokens !== null && payload?.tokens !== undefined) stage.tokens = payload.tokens
  if (payload?.cost_usd !== null && payload?.cost_usd !== undefined) stage.cost_usd = payload.cost_usd
  if (isPresentString(payload?.model)) stage.model = payload.model
  return stage
}

function payloadVerdict(payload) {
  if (payload?.ok) return 'pass'
  return payload?.error ? 'error' : 'fail'
}

export function parseCasePayload(output, caseId = 'unknown') {
  try {
    return JSON.parse(stripJsonFences(output))
  } catch {
    return {
      caseId,
      ok: false,
      durationMs: null,
      caseElapsedMs: null,
      tokens: null,
      cost_usd: null,
      model: null,
      evaluation: null,
      guardrails: [],
      judge: null,
      error: 'output parse failed',
    }
  }
}

function buildDispatchStats(dispatchTimes = {}, env = process.env) {
  const threshold = Number(env.PARALLEL_DISPATCH_THRESHOLD_MS || DEFAULT_PARALLEL_DISPATCH_THRESHOLD_MS)
  const numericTimes = Object.values(dispatchTimes).filter((value) => Number.isFinite(value))
  const spread = numericTimes.length > 0 ? Math.max(...numericTimes) - Math.min(...numericTimes) : 0
  return {
    dispatch_spread_ms: spread,
    dispatch_serial_warning: spread >= threshold,
    parallel_dispatch_threshold_ms: threshold,
  }
}

function toCaseReport(caseDef, payload) {
  const stage = buildStageFromPayload(payload, caseDef.phaseId)
  const verdict = payloadVerdict(payload)
  const report = {
    caseId: caseDef.id,
    featureId: caseDef.featureId,
    phaseId: caseDef.phaseId,
    ...(caseDef.suite !== undefined ? { suite: caseDef.suite } : {}),
    verdict,
    stages: [stage],
    gates: { passed: verdict === 'pass', blocking: [] },
    metrics: aggregateCaseMetrics([stage]),
    ...(caseDef.expected_verdict !== undefined ? { regression_match: verdict === caseDef.expected_verdict } : {}),
  }
  if (payload?.error) report.error = payload.error
  return report
}

export function buildOrchestratorReport({
  caseDefs,
  payloads,
  startedAt,
  endedAt,
  runId = nowRunId(),
  env = process.env,
  configuredEvalModel = null,
  settledModels = [],
  dispatchTimes = {},
} = {}) {
  const cases = caseDefs.map((caseDef, index) => toCaseReport(caseDef, payloads[index]))
  const observedModels = settledModels.length > 0
    ? settledModels
    : payloads.map((payload) => payload?.model ?? null)
  const authority = resolveEvalAuthority(env, { configuredEvalModel, settledModels: observedModels })
  const dispatch = buildDispatchStats(dispatchTimes, env)
  const aggregate = {
    authoritative: authority.authoritative,
    eval_model: authority.eval_model,
    eval_model_source: authority.eval_model_source,
    ...dispatch,
    ...aggregateBatchMetrics(cases),
  }
  return {
    adapter: 'qa-plan-orchestrator',
    runId,
    startedAt,
    endedAt,
    cases,
    aggregate,
  }
}

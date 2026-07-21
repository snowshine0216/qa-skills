// Eval-case payload/result shaping (Batch 4 extraction from evalPhaseRunner.mjs).
//
// buildExecutionResult is the canonical phase-execution result shape (used by both the
// success and error paths of runEvalPhase); buildCaseResultPayload/writeUsageSidecar shape and
// persist the per-case result.json + cost_report.json the eval orchestrator reads back.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export function zeroTokens() {
  return {
    input: 0,
    output: 0,
    total: 0,
    cache_read: 0,
    cache_creation: 0,
  }
}

export function buildExecutionResult(overrides = {}) {
  return {
    ok: false,
    durationMs: null,
    tokens: zeroTokens(),
    cost_usd: 0,
    model: null,
    producedArtifacts: [],
    error: null,
    ...overrides,
  }
}

export function buildFallbackEvaluation(phaseId, error) {
  return {
    phaseId,
    validators: [],
    quantitative: null,
    artifact_paths: [],
    notes: [error ? `phase execution failed: ${error}` : 'phase execution failed: unknown error'],
  }
}

export function normalizeEvaluation(phaseId, evaluation, error = null) {
  if (!evaluation) return buildFallbackEvaluation(phaseId, error)
  return {
    phaseId,
    validators: evaluation.validators ?? [],
    quantitative: evaluation.quantitative ?? null,
    artifact_paths: evaluation.artifact_paths ?? [],
    notes: evaluation.notes ?? [],
  }
}

export function buildCaseResultPayload(caseDef, report, caseElapsedMs) {
  const stage = report.stages?.[0]
  const phaseId = report.phaseId ?? stage?.evaluation?.phaseId ?? caseDef.phaseId
  return {
    caseId: report.caseId ?? caseDef.id,
    featureId: report.featureId ?? caseDef.featureId ?? caseDef.id,
    phaseId,
    ok: report.verdict === 'pass',
    durationMs: stage?.durationMs ?? null,
    caseElapsedMs,
    tokens: stage?.tokens ?? zeroTokens(),
    cost_usd: typeof stage?.cost_usd === 'number' ? stage.cost_usd : 0,
    model: stage?.model ?? null,
    evaluation: normalizeEvaluation(phaseId, stage?.evaluation, report.error ?? null),
    guardrails: stage?.guardrails ?? [],
    judge: stage?.judge ?? null,
    error: report.verdict === 'error' ? (report.error ?? 'runCase failed') : null,
  }
}

export async function writeUsageSidecar(runDir, caseId, tokens, costUsd, model, durationMs) {
  const agentUsageDir = join(runDir, '.agent_usage')
  await mkdir(agentUsageDir, { recursive: true })
  const ts = Date.now()
  const sidecar = { caseId, timestamp: ts, tokens, cost_usd: costUsd, model, durationMs }
  await writeFile(join(agentUsageDir, `${caseId}_${ts}.json`), JSON.stringify(sidecar, null, 2) + '\n', 'utf8')

  const reportPath = join(runDir, 'cost_report.json')
  let report = { cases: [], totals: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0, cost_usd: 0 } }
  try {
    const existing = JSON.parse(await readFile(reportPath, 'utf8'))
    if (Array.isArray(existing.cases) && existing.totals) report = existing
  } catch { /* start fresh */ }

  report.cases.push(sidecar)
  for (const key of ['input', 'output', 'total', 'cache_read', 'cache_creation']) {
    report.totals[key] += tokens?.[key] ?? 0
  }
  report.totals.cost_usd += costUsd ?? 0
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
}

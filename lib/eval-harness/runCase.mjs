import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runGuardrails } from './guardrails.mjs'
import { runJudges } from './judge.mjs'
import { evaluateGates, appliesStageFailure } from './gates.mjs'
import { aggregateCaseMetrics } from './metrics.mjs'
import { estimateCostUsd } from './cost.mjs'

async function writeTranscript(runDir, data) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(join(evalDir, 'transcript.json'), JSON.stringify(data, null, 2), 'utf8')
}

const ERROR_METRICS = {
  first_pass_quality: null, quality_score: null, overall_judge: null,
  total_cost_usd: 0, total_duration_ms: 0,
  total_tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 },
}

function isPresentString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function resolveFeatureId(caseDef) {
  return isPresentString(caseDef.featureId)
    ? caseDef.featureId
    : caseDef.id
}

function buildCaseMeta(caseDef) {
  return {
    featureId: resolveFeatureId(caseDef),
    ...(isPresentString(caseDef.phaseId) ? { phaseId: caseDef.phaseId } : {}),
    ...(isPresentString(caseDef.expectedDir) ? { expectedDir: caseDef.expectedDir } : {}),
  }
}

export async function runCase(adapter, caseDef, {
  runDir,
  fixtureDir,
  judgeMode = 'stub',
  env = {},
  onStageStart,
  onStageEnd,
} = {}) {
  const caseMeta = buildCaseMeta(caseDef)
  try {
    return await runCaseInner(adapter, caseDef, { runDir, fixtureDir, judgeMode, env, onStageStart, onStageEnd })
  } catch (e) {
    return {
      caseId: caseDef.id,
      ...caseMeta,
      verdict: 'error',
      stages: [],
      gates: { passed: false, blocking: [] },
      metrics: ERROR_METRICS,
      error: e?.message || String(e),
    }
  }
}

async function runCaseInner(adapter, caseDef, {
  runDir,
  fixtureDir,
  judgeMode = 'stub',
  env = {},
  onStageStart,
  onStageEnd,
}) {
  const caseMeta = buildCaseMeta(caseDef)
  const { featureId } = caseMeta
  const caseCtx = await adapter.loadCase({ caseDef, fixtureDir, runDir, env })
  const stages = []
  const transcriptStages = []

  for (const stageDef of adapter.stages) {
    const { id: stageId, retryable = true, maxRounds = 1 } = stageDef
    const effectiveMax = retryable ? (caseDef.max_rounds ?? maxRounds) : 1

    let lastResult = null
    let round = 0

    while (round < effectiveMax) {
      round++
      onStageStart?.({ stageId, round })

      const t0 = Date.now()
      const raw = await adapter.runStage({ stageId, round, runDir, env, featureId, caseCtx })
      const elapsed = Date.now() - t0

      const guardrailKey = isPresentString(caseCtx?.phaseId)
        ? caseCtx.phaseId
        : stageId
      const guardrailSpecs = adapter.guardrails?.[guardrailKey] ?? []
      const guardrailResults = await runGuardrails({
        specs: guardrailSpecs,
        ctx: {
          runDir,
          caseId: caseDef.id,
          featureId: isPresentString(caseCtx?.featureId) ? caseCtx.featureId : featureId,
          ...(isPresentString(caseCtx?.phaseId) ? { phaseId: caseCtx.phaseId } : {}),
          ...(isPresentString(caseCtx?.expectedDir) ? { expectedDir: caseCtx.expectedDir } : {}),
        },
      })

      const judgeResult = (judgeMode !== 'stub' && raw.judge)
        ? raw.judge
        : await runJudges({ stageId, runDir, mode: judgeMode, ...(adapter.judges?.[stageId] ?? {}) })

      const ok = Boolean(raw.ok)

      const cost_usd = typeof raw.cost_usd === 'number'
        ? raw.cost_usd
        : (raw.tokens ? estimateCostUsd(raw.tokens, raw.model) : undefined)

      lastResult = {
        stageId,
        round,
        ok,
        durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : elapsed,
        guardrails: guardrailResults,
        ...(raw.tokens ? { tokens: raw.tokens } : {}),
        ...(cost_usd !== undefined ? { cost_usd } : {}),
        judge: judgeResult,
        ...(raw.evaluation != null ? { evaluation: raw.evaluation } : {}),
        ...(isPresentString(raw.model) ? { model: raw.model } : {}),
        retryable,
        maxRounds: effectiveMax,
      }

      // Collect raw transcript fields (toolCalls, artifacts, turns, durationMs) if present
      const transcriptEntry = { stageId, round, durationMs: lastResult.durationMs }
      if (raw.toolCalls !== undefined) transcriptEntry.toolCalls = raw.toolCalls
      if (raw.artifacts !== undefined) transcriptEntry.artifacts = raw.artifacts
      if (raw.turns !== undefined) transcriptEntry.turns = raw.turns
      transcriptStages.push(transcriptEntry)

      onStageEnd?.({ stageId, round, ok, result: lastResult })

      if (ok) break
    }

    if (!lastResult.ok && retryable && round >= effectiveMax) {
      lastResult = { ...lastResult, exhausted: true }
    }

    stages.push(lastResult)

    // Early exit: if this stage has hard gates and they block, skip remaining stages
    const stageGates = evaluateGates({
      stages,
      policy: { [stageId]: adapter.gates?.[stageId] ?? [] },
    })
    if (!stageGates.passed) break
  }

  await writeTranscript(runDir, { caseId: caseDef.id, stages: transcriptStages })

  const ranStageIds = new Set(stages.map((s) => s.stageId))
  const effectiveGatePolicy = Object.fromEntries(
    Object.entries(adapter.gates ?? {}).filter(([stageId]) => ranStageIds.has(stageId))
  )
  const gates = evaluateGates({ stages, policy: effectiveGatePolicy })
  const metrics = aggregateCaseMetrics(stages)
  const verdict = (!gates.passed || stages.some(appliesStageFailure)) ? 'fail' : 'pass'

  const regression_match = caseDef.expected_verdict !== undefined
    ? verdict === caseDef.expected_verdict
    : undefined

  return { caseId: caseDef.id, ...caseMeta, verdict, stages, gates, metrics, ...(regression_match !== undefined ? { regression_match } : {}) }
}

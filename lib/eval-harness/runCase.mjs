import { runGuardrails } from './guardrails.mjs'
import { runJudges } from './judge.mjs'
import { evaluateGates, appliesStageFailure } from './gates.mjs'
import { aggregateCaseMetrics } from './metrics.mjs'

export async function runCase(adapter, caseDef, {
  runDir,
  judgeMode = 'stub',
  env = {},
  onStageStart,
  onStageEnd,
} = {}) {
  const caseCtx = await adapter.loadCase(caseDef)
  const stages = []

  for (const stageDef of adapter.stages) {
    const { id: stageId, retryable = true, maxRounds = 1 } = stageDef
    const effectiveMax = retryable ? (caseDef.max_rounds ?? maxRounds) : 1

    let lastResult = null
    let round = 0

    while (round < effectiveMax) {
      round++
      onStageStart?.({ stageId, round })

      const t0 = Date.now()
      const raw = await adapter.runStage({ stageId, round, runDir, env, caseCtx })
      const elapsed = Date.now() - t0

      const guardrailSpecs = adapter.guardrails?.[stageId] ?? []
      const guardrailResults = await runGuardrails({
        specs: guardrailSpecs,
        ctx: { runDir, featureId: caseDef.id },
      })

      const judgeResult = (judgeMode !== 'stub' && raw.judge)
        ? raw.judge
        : await runJudges({ stageId, runDir, mode: judgeMode, ...(adapter.judges?.[stageId] ?? {}) })

      const ok = Boolean(raw.ok)

      lastResult = {
        stageId,
        round,
        ok,
        durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : elapsed,
        guardrails: guardrailResults,
        ...(raw.tokens ? { tokens: raw.tokens } : {}),
        judge: judgeResult,
        retryable,
        maxRounds: effectiveMax,
      }

      onStageEnd?.({ stageId, round, ok, result: lastResult })

      if (ok) break
    }

    if (!lastResult.ok && retryable && round >= effectiveMax) {
      lastResult = { ...lastResult, exhausted: true }
    }

    stages.push(lastResult)
  }

  const gates = evaluateGates({ stages, policy: adapter.gates })
  const metrics = aggregateCaseMetrics(stages)
  const verdict = (!gates.passed || stages.some(appliesStageFailure)) ? 'fail' : 'pass'

  const regression_match = caseDef.expected_verdict !== undefined
    ? verdict === caseDef.expected_verdict
    : undefined

  return { caseId: caseDef.id, verdict, stages, gates, metrics, ...(regression_match !== undefined ? { regression_match } : {}) }
}

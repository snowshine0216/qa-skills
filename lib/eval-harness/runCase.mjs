import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runGuardrails } from './guardrails.mjs'
import { runJudges } from './judge.mjs'
import { evaluateGates, appliesStageFailure } from './gates.mjs'
import { aggregateCaseMetrics } from './metrics.mjs'

async function writeTranscript(runDir, data) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(join(evalDir, 'transcript.json'), JSON.stringify(data, null, 2), 'utf8')
}

export async function runCase(adapter, caseDef, {
  runDir,
  fixtureDir,
  judgeMode = 'stub',
  env = {},
  onStageStart,
  onStageEnd,
} = {}) {
  const caseCtx = await adapter.loadCase({ caseDef, fixtureDir, runDir })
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

      // Collect raw transcript fields (toolCalls, artifacts, turns) if present
      const transcriptEntry = { stageId, round }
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
  }

  await writeTranscript(runDir, { caseId: caseDef.id, stages: transcriptStages })

  const gates = evaluateGates({ stages, policy: adapter.gates })
  const metrics = aggregateCaseMetrics(stages)
  const verdict = (!gates.passed || stages.some(appliesStageFailure)) ? 'fail' : 'pass'

  const regression_match = caseDef.expected_verdict !== undefined
    ? verdict === caseDef.expected_verdict
    : undefined

  return { caseId: caseDef.id, verdict, stages, gates, metrics, ...(regression_match !== undefined ? { regression_match } : {}) }
}

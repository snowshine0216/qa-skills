import { cp, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter } from '../../../../lib/eval-harness/index.mjs'
import { spawnLlmGrader } from './lib/llmGrader.mjs'
import { GUARDRAILS } from './lib/guardrails.mjs'
import { PHASE_EVALUATORS } from './perPhase/index.mjs'
import { runEvalPhase } from '../../scripts/lib/evalPhaseRunner.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

export const defaultCasesPath = resolve(__dirname, 'cases.json')
export const PHASE_UNDER_TEST_STAGE_ID = 'phase_under_test'

function normalizeGraderScore(score) {
  if (score === 'unknown') return score
  if (typeof score !== 'number' || !Number.isFinite(score)) return null
  return Math.min(1, Math.max(0, score / 5))
}

function bridgeGraderResult(graderResult) {
  const scores = Object.fromEntries(
    Object.entries(graderResult.scores ?? {}).map(([dimension, score]) => [dimension, normalizeGraderScore(score)]),
  )
  const numericScores = Object.values(scores).filter((score) => typeof score === 'number' && Number.isFinite(score))
  return {
    scores,
    overall: numericScores.length > 0
      ? numericScores.reduce((sum, score) => sum + score, 0) / numericScores.length
      : null,
    rationale: graderResult.rationale ?? '',
  }
}

async function assertDirectory(path, label) {
  if (!path) throw new Error(`${label} is required`)
  const resolvedPath = resolve(path)
  let info
  try {
    info = await stat(resolvedPath)
  } catch {
    throw new Error(`${label} not found: ${resolvedPath}`)
  }
  if (!info.isDirectory()) {
    throw new Error(`${label} is not a directory: ${resolvedPath}`)
  }
  return resolvedPath
}

function buildFailureEvaluation(phaseId, error) {
  return {
    phaseId,
    validators: [],
    quantitative: null,
    artifact_paths: [],
    notes: [`phase execution failed: ${error ?? 'unknown error'}`],
  }
}

function normalizeEvaluation(phaseId, evaluation) {
  return {
    phaseId,
    validators: evaluation.validators ?? [],
    quantitative: evaluation.quantitative ?? null,
    artifact_paths: evaluation.artifact_paths ?? [],
    notes: evaluation.notes ?? [],
  }
}

async function hydrateExpectedArtifacts(runDir, expectedDir) {
  await cp(expectedDir, resolve(runDir, 'expected'), { recursive: true, force: true })
}

function deriveExpectedDir(fixtureDir) {
  return resolve(dirname(fixtureDir), 'expected')
}

function buildFailureStage(runEvalResult, phaseId) {
  return {
    ok: false,
    durationMs: runEvalResult.durationMs,
    tokens: runEvalResult.tokens,
    cost_usd: runEvalResult.cost_usd,
    model: runEvalResult.model,
    judge: null,
    evaluation: buildFailureEvaluation(phaseId, runEvalResult.error),
  }
}

export const adapter = defineAdapter({
  name: 'qa-plan-orchestrator',
  version: '2.0.0',
  stages: [{ id: PHASE_UNDER_TEST_STAGE_ID, retryable: false }],

  loadCase: async ({ caseDef, fixtureDir }) => {
    const resolvedFixtureDir = await assertDirectory(fixtureDir ?? caseDef.fixture, 'fixtureDir')
    const resolvedExpectedDir = deriveExpectedDir(resolvedFixtureDir)
    await assertDirectory(resolvedExpectedDir, 'expectedDir')

    if (caseDef.expectedDir && resolve(caseDef.expectedDir) !== resolvedExpectedDir) {
      throw new Error(`expectedDir mismatch for ${caseDef.id}: ${caseDef.expectedDir}`)
    }

    return {
      featureId: caseDef.featureId ?? caseDef.id,
      phaseId: caseDef.phaseId,
      expectedDir: resolvedExpectedDir,
    }
  },

  runStage: async ({ stageId, runDir, caseCtx, env = {} }) => {
    if (stageId !== PHASE_UNDER_TEST_STAGE_ID) {
      return {
        ok: false,
        durationMs: null,
        tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 },
        cost_usd: 0,
        model: null,
        judge: null,
        evaluation: buildFailureEvaluation(caseCtx.phaseId, `unknown stage: ${stageId}`),
      }
    }

    const { featureId, phaseId, expectedDir } = caseCtx
    const runEvalResult = await runEvalPhase({ phaseId, featureId, runDir, env })
    if (!runEvalResult.ok) return buildFailureStage(runEvalResult, phaseId)

    await hydrateExpectedArtifacts(runDir, expectedDir)
    const evaluator = PHASE_EVALUATORS[phaseId]
    if (!evaluator) return buildFailureStage({ ...runEvalResult, error: `No evaluator for ${phaseId}` }, phaseId)

    const evaluation = await evaluator.evaluate({ runDir, featureId, expectedDir })
    const validatorsPass = !evaluation.missing && (evaluation.validators ?? []).every((validator) => validator.ok)
    const judge = env.ENABLE_LLM_GRADER === 'true'
      ? bridgeGraderResult(await spawnLlmGrader({ phaseId, featureId, runDir }))
      : null

    return {
      ok: validatorsPass,
      durationMs: runEvalResult.durationMs,
      tokens: runEvalResult.tokens,
      cost_usd: runEvalResult.cost_usd,
      model: runEvalResult.model,
      judge,
      evaluation: normalizeEvaluation(phaseId, evaluation),
    }
  },

  guardrails: GUARDRAILS,
  gates: {},
})

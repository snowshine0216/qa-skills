// adapter.mjs — plugs qa-plan-orchestrator into the eval harness.
//
// Evaluation-only: expects phase artifacts to be pre-populated in runDir
// (e.g., via allocIsolatedRunDir with a fixture dir pointing to an existing
// orchestrator run). runStage delegates to the per-phase evaluators and
// reports ok based on their validators.

import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter } from '../../../../lib/eval-harness/index.mjs'
import { PHASE_EVALUATORS } from './perPhase/index.mjs'
import { spawnLlmGrader } from './lib/llmGrader.mjs'
import { GUARDRAILS } from './lib/guardrails.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const LLM_GRADER_ENABLED = process.env.ENABLE_LLM_GRADER === 'true'

export const defaultCasesPath = resolve(__dirname, 'cases.json')

// Phases whose validator outcomes are recorded for observability only.
// They never fail the case — ok is always true regardless of validator results.
const OBSERVABILITY_ONLY_STAGES = new Set([
  'phase_4a_subcategory_draft',
  'phase_4b_category_layering',
  'phase_5a_refinement',
  'phase_5b_refinement',
])

const STAGE_TO_PHASE = {
  phase_3_coverage_mapping: 'phase3',
  phase_4a_subcategory_draft: 'phase4a',
  phase_4b_category_layering: 'phase4b',
  phase_5a_refinement: 'phase5a',
  phase_5b_refinement: 'phase5b',
  phase_6_quality_refactor: 'phase6',
  phase_7_finalize: 'phase7',
}

/**
 * Bridge spawnLlmGrader output to the shape runCase.mjs expects for judges:
 *   { scores, overall, rationale }
 * spawnLlmGrader does not aggregate an overall score, so overall is null.
 * Used when ENABLE_LLM_GRADER=true; raw.judge is forwarded by runCase when
 * judgeMode !== 'stub'.
 */
function bridgeGraderResult(graderResult) {
  return {
    scores: graderResult.scores ?? {},
    overall: null,
    rationale: graderResult.rationale ?? '',
  }
}

export const adapter = defineAdapter({
  name: 'qa-plan-orchestrator',
  version: '2.0.0',

  stages: [
    { id: 'phase_3_coverage_mapping', retryable: false },
    { id: 'phase_4a_subcategory_draft', retryable: true, maxRounds: 3 },
    { id: 'phase_4b_category_layering', retryable: true, maxRounds: 3 },
    { id: 'phase_5a_refinement', retryable: true, maxRounds: 3 },
    { id: 'phase_5b_refinement', retryable: true, maxRounds: 3 },
    { id: 'phase_6_quality_refactor', retryable: true, maxRounds: 3 },
    { id: 'phase_7_finalize', retryable: false },
  ],

  loadCase: async ({ caseDef }) => ({ featureId: caseDef.id }),

  runStage: async ({ stageId, runDir, caseCtx }) => {
    const { featureId } = caseCtx

    if (!Object.prototype.hasOwnProperty.call(STAGE_TO_PHASE, stageId)) {
      return { ok: false, failure: `unknown stage: ${stageId}` }
    }

    const phaseId = STAGE_TO_PHASE[stageId]
    const evaluator = PHASE_EVALUATORS[phaseId]

    if (!evaluator) {
      process.stderr.write(`[adapter] no evaluator for phaseId "${phaseId}" (stageId: "${stageId}") — skipping\n`)
      return { ok: true }
    }

    const t0 = Date.now()
    const result = await evaluator.evaluate({ runDir, featureId })
    const durationMs = Date.now() - t0

    // Observability-only stages: validators run for visibility but never block.
    const validatorsPass = !result.missing && result.validators.every((v) => v.ok)
    const ok = OBSERVABILITY_ONLY_STAGES.has(stageId) ? true : validatorsPass

    if (LLM_GRADER_ENABLED) {
      const graderResult = await spawnLlmGrader({ phaseId, featureId, runDir })
      return { ok, durationMs, judge: bridgeGraderResult(graderResult) }
    }

    return { ok, durationMs }
  },

  guardrails: GUARDRAILS,

  gates: {
    phase_3_coverage_mapping: ['ledger_exists', 'all_sections_present'],
    phase_6_quality_refactor: ['xmind_hierarchy', 'executable_steps', 'final_layering', 'e2e_minimum'],
  },
})

// adapter.mjs — plugs qa-plan-orchestrator into the eval harness.
//
// Evaluation-only: expects phase artifacts to be pre-populated in runDir
// (e.g., via allocIsolatedRunDir with a fixture dir pointing to an existing
// orchestrator run). runStage delegates to the per-phase evaluators and
// reports ok based on their validators.

import { readFile, stat } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter } from '../../../../lib/eval-harness/index.mjs'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../scripts/lib/qaPlanValidators.mjs'
import { findLatestDraft } from './perPhase/shared/readArtifact.mjs'
import { PHASE_EVALUATORS } from './perPhase/index.mjs'
import { spawnLlmGrader } from './lib/llmGrader.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..')

export const defaultCasesPath = resolve(__dirname, 'cases.json')

const REQUIRED_LEDGER_SECTIONS = [
  '## Feature Summary',
  '## Feature Classification',
  '## Source Inventory',
  '## Primary User Journeys',
  '## Entry Points',
  '## Core Capability Families',
  '## Error / Recovery Behaviors',
  '## Known Risks / Regressions',
  '## Permissions / Auth / Data Constraints',
  '## Environment / Platform Constraints',
  '## Setup / Fixtures Needed',
  '## Mandatory Coverage Candidates',
]

const STAGE_TO_PHASE = {
  phase_3_coverage_mapping: 'phase3',
  phase_4a_subcategory_draft: 'phase4a',
  phase_4b_category_layering: 'phase4b',
  phase_5a_refinement: 'phase5a',
  phase_5b_refinement: 'phase5b',
  phase_6_quality_refactor: 'phase6',
  phase_7_finalize: 'phase7',
}

async function readDraftContent(runDir) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) return null
  return readFile(draft.path, 'utf8').catch(() => null)
}

function validatorCheck(id, fn) {
  return {
    id,
    check: async ({ runDir }) => {
      const content = await readDraftContent(runDir)
      if (!content) return { ok: false, failure: 'phase6 draft not found' }
      const result = fn(content)
      return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || `${id} failed` }
    },
  }
}

const GUARDRAILS = {
  phase_3_coverage_mapping: [
    {
      id: 'ledger_exists',
      check: async ({ runDir, featureId }) => {
        try {
          await stat(join(runDir, 'context', `coverage_ledger_${featureId}.md`))
          return { ok: true }
        } catch {
          return { ok: false, failure: `coverage_ledger_${featureId}.md not found in context/` }
        }
      },
    },
    {
      id: 'all_sections_present',
      check: async ({ runDir, featureId }) => {
        const path = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
        let content
        try { content = await readFile(path, 'utf8') }
        catch { return { ok: false, failure: `coverage_ledger_${featureId}.md not found` } }
        const missing = REQUIRED_LEDGER_SECTIONS.filter((s) => !content.includes(s))
        return missing.length === 0
          ? { ok: true }
          : { ok: false, failure: `missing sections: ${missing.join(', ')}` }
      },
    },
  ],
  phase_6_quality_refactor: [
    validatorCheck('xmind_hierarchy', validateXMindMarkHierarchy),
    validatorCheck('executable_steps', validateExecutableSteps),
    {
      id: 'final_layering',
      check: async ({ runDir, featureId }) => {
        const content = await readDraftContent(runDir)
        if (!content) return { ok: false, failure: 'phase6 draft not found' }
        let coverageLedger = null
        try {
          const raw = await readFile(join(runDir, 'context', `coverage_ledger_${featureId}.json`), 'utf8')
          coverageLedger = JSON.parse(raw)
        } catch { /* no ledger json — validator runs without it */ }
        const result = validateFinalLayering(content, { minScenariosPerCanonical: 2, coverageLedger })
        return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || 'final_layering failed' }
      },
    },
    {
      id: 'e2e_minimum',
      check: async ({ runDir }) => {
        const content = await readDraftContent(runDir)
        if (!content) return { ok: false, failure: 'phase6 draft not found' }
        let task = {}
        try {
          const raw = await readFile(join(runDir, 'task.json'), 'utf8')
          task = JSON.parse(raw)
        } catch { /* task.json absent — default to user_facing */ }
        const fc = String(task.feature_classification || '').toLowerCase() === 'non_user_facing'
          ? 'non_user_facing' : 'user_facing'
        const result = validateE2EMinimum(content, { featureClassification: fc })
        return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || 'e2e_minimum failed' }
      },
    },
  ],
}

/**
 * Bridge spawnLlmGrader output to the shape runCase.mjs expects for judges:
 *   { scores, overall, rationale }
 * spawnLlmGrader does not aggregate an overall score, so overall is null.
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

  loadCase: async (caseDef) => ({ featureId: caseDef.id }),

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
    const ok = !result.missing && result.validators.every((v) => v.ok)

    const graderEnabled = process.env.ENABLE_LLM_GRADER === 'true'
    if (graderEnabled) {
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

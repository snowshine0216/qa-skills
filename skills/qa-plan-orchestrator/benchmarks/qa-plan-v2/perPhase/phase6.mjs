/**
 * phase6 evaluator — quality refactor.
 *
 * Phase 6 is the last phase before promotion to qa_plan_final.md, so we run
 * the existing four final-output validators *under the per-phase namespace*.
 * The dashboard heatmap then has the same row shape for every phase, and a
 * regression in phase 6 surfaces alongside phase-3/4/5 regressions in one
 * view rather than as a separate "score" block.
 *
 * Reuses the production validators directly — when those move, this module
 * does not need to be touched.
 */
import { findLatestDraft, readJsonIfExists, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'
import { contextPath } from './shared/readArtifact.mjs'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../../scripts/lib/qaPlanValidators.mjs'

function classifyFeature(task) {
  return String(task?.feature_classification || '').toLowerCase() === 'non_user_facing'
    ? 'non_user_facing'
    : 'user_facing'
}

export async function evaluate({ runDir, featureId, task = {} }) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase6_draft_present', ok: false, failures: ['No drafts/qa_plan_phase6_r<N>.md found'] }],
      artifact_paths: [],
      notes: ['phase 6 draft not present — fixture incomplete'],
    }
  }

  const content = await readTextIfExists(draft.path)
  if (!content) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase6_draft_present', ok: false, failures: [`Draft unreadable: ${draft.path}`] }],
      artifact_paths: [],
      notes: [],
    }
  }

  const ledger = await readJsonIfExists(contextPath(runDir, `coverage_ledger_${featureId}.json`))
  const fc = classifyFeature(task)

  const checks = [
    {
      name: 'phase6_draft_present',
      result: { ok: true, failures: [] },
    },
    {
      name: 'xmind_hierarchy',
      result: validateXMindMarkHierarchy(content),
    },
    {
      name: 'executable_steps',
      result: validateExecutableSteps(content),
    },
    {
      name: 'final_layering',
      result: validateFinalLayering(content, { minScenariosPerCanonical: 2, coverageLedger: ledger }),
    },
    {
      name: 'e2e_minimum',
      result: validateE2EMinimum(content, { featureClassification: fc }),
    },
  ]

  const validators = checks.map(({ name, result }) => ({
    name,
    ok: Boolean(result.ok),
    failures: Array.isArray(result.failures) ? result.failures : [],
  }))

  return {
    phase: 'phase6',
    missing: false,
    quantitative: {
      draft_round: draft.round,
      line_count: content.split('\n').length,
      byte_size: content.length,
      feature_classification: fc,
    },
    validators,
    artifact_paths: [relativeTo(runDir, draft.path)],
    notes: [],
  }
}

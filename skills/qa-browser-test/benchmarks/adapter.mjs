// adapter.mjs — qa-browser-test eval harness adapter skeleton.
//
// Covers stages 2–5 and 10 of the 10-stage qa-browser-test pipeline.
// Stages 6–9 are orchestrator-driven or involve live browser execution;
// they are excluded from automated eval for now.
//
// This is a skeleton: runStage stubs return ok:true. Implement each stage's
// actual subprocess invocation (via runBrowserTestStage) as the pipeline matures.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineAdapter, builtInChecks } from '../../../lib/eval-harness/index.mjs'

const ARTIFACT_CHECKS = {
  stage_2_knowledge_retrieval: [
    builtInChecks.fileExists({ path: 'context/wiki_knowledge.md' }),
    builtInChecks.nonEmptyFile({ path: 'context/wiki_knowledge.md' }),
  ],
  stage_3_dependency_classification: [
    builtInChecks.fileExists({ path: 'objects_to_create.json' }),
    builtInChecks.jsonValid({ path: 'objects_to_create.json' }),
  ],
  stage_4_test_plan_creation: [
    builtInChecks.fileExists({ path: 'test_progress.md' }),
    builtInChecks.nonEmptyFile({ path: 'test_progress.md' }),
  ],
  stage_5_test_plan_review: [
    builtInChecks.fileExists({ path: 'test_progress.md' }),
  ],
  stage_10_report_generation: [
    builtInChecks.fileExists({ path: 'final_report.md' }),
    builtInChecks.nonEmptyFile({ path: 'final_report.md' }),
  ],
}

function makeGuardrails(stageId) {
  return (ARTIFACT_CHECKS[stageId] || []).map((checkFn, i) => ({
    id: `${stageId}_check_${i}`,
    check: checkFn,
  }))
}

export const adapter = defineAdapter({
  name: 'qa-browser-test',
  version: '0.1.0',

  stages: [
    { id: 'stage_2_knowledge_retrieval', retryable: false },
    { id: 'stage_3_dependency_classification', retryable: false },
    { id: 'stage_4_test_plan_creation', retryable: true, maxRounds: 2 },
    { id: 'stage_5_test_plan_review', retryable: false },
    { id: 'stage_10_report_generation', retryable: false },
  ],

  loadCase: async (caseDef) => {
    const planPath = join(caseDef.fixture, 'qa_plan.md')
    let planExists = false
    try { await readFile(planPath); planExists = true } catch { /* no plan yet */ }
    return { caseId: caseDef.id, planPath, planExists }
  },

  // TODO: replace with real subprocess invocations per stage as the benchmark matures.
  // Each stage should invoke the corresponding qa-browser-test script and return
  // { ok: exitCode === 0, durationMs }.
  runStage: async ({ stageId, round, runDir, env, caseCtx }) => ({ ok: true }),

  guardrails: {
    stage_2_knowledge_retrieval: makeGuardrails('stage_2_knowledge_retrieval'),
    stage_3_dependency_classification: makeGuardrails('stage_3_dependency_classification'),
    stage_4_test_plan_creation: makeGuardrails('stage_4_test_plan_creation'),
    stage_5_test_plan_review: makeGuardrails('stage_5_test_plan_review'),
    stage_10_report_generation: makeGuardrails('stage_10_report_generation'),
  },

  gates: {
    stage_3_dependency_classification: ['stage_3_dependency_classification_check_0', 'stage_3_dependency_classification_check_1'],
    stage_4_test_plan_creation: ['stage_4_test_plan_creation_check_0'],
    stage_10_report_generation: ['stage_10_report_generation_check_0'],
  },
})

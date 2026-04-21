// adapter.mjs — qa-browser-test eval harness adapter skeleton.
//
// Covers stages 2–5 and 10 of the 10-stage qa-browser-test pipeline.
// Stages 6–9 are orchestrator-driven or involve live browser execution;
// they are excluded from automated eval for now.
//
// This is a skeleton: runStage stubs return ok:true. Implement each stage's
// actual subprocess invocation (via runBrowserTestStage) as the pipeline matures.

import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter, builtInChecks } from '../../../lib/eval-harness/index.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const defaultCasesPath = resolve(__dirname, 'cases.json')

const ARTIFACT_CHECKS = {
  stage_2_knowledge_retrieval: [
    { id: 'wiki_knowledge_exists', check: builtInChecks.fileExists({ path: 'context/wiki_knowledge.md' }) },
    { id: 'wiki_knowledge_nonempty', check: builtInChecks.nonEmptyFile({ path: 'context/wiki_knowledge.md' }) },
  ],
  stage_3_dependency_classification: [
    { id: 'objects_json_exists', check: builtInChecks.fileExists({ path: 'objects_to_create.json' }) },
    { id: 'objects_json_valid', check: builtInChecks.jsonValid({ path: 'objects_to_create.json' }) },
  ],
  stage_4_test_plan_creation: [
    { id: 'test_progress_exists', check: builtInChecks.fileExists({ path: 'test_progress.md' }) },
    { id: 'test_progress_nonempty', check: builtInChecks.nonEmptyFile({ path: 'test_progress.md' }) },
    { id: 'test_progress_has_scenarios', check: builtInChecks.containsSections({ path: 'test_progress.md', sections: ['## Scenario'] }) },
    { id: 'test_progress_has_steps', check: builtInChecks.lineCountAtLeast({ path: 'test_progress.md', min: 10 }) },
  ],
  stage_5_test_plan_review: [
    { id: 'test_progress_exists', check: builtInChecks.fileExists({ path: 'test_progress.md' }) },
    { id: 'test_progress_substantive', check: builtInChecks.lineCountAtLeast({ path: 'test_progress.md', min: 10 }) },
  ],
  stage_10_report_generation: [
    { id: 'final_report_exists', check: builtInChecks.fileExists({ path: 'final_report.md' }) },
    { id: 'final_report_nonempty', check: builtInChecks.nonEmptyFile({ path: 'final_report.md' }) },
    { id: 'final_report_has_summary', check: builtInChecks.containsSections({ path: 'final_report.md', sections: ['## Summary'] }) },
    { id: 'final_report_has_failures', check: builtInChecks.containsSections({ path: 'final_report.md', sections: ['## Failures'] }) },
  ],
}

function makeGuardrails(stageId) {
  return (ARTIFACT_CHECKS[stageId] || [])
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

  loadCase: async ({ caseDef, fixtureDir }) => {
    const planPath = join(fixtureDir || caseDef.fixture || '', 'qa_plan.md')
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

  judges: {
    stage_4_test_plan_creation: {
      rubrics: [
        { dimension: 'test_plan_specificity', rubricPath: resolve(__dirname, 'rubrics/test_plan_specificity.md'), weight: 1 },
      ],
    },
    stage_5_test_plan_review: {
      rubrics: [
        { dimension: 'review_coverage', rubricPath: resolve(__dirname, 'rubrics/review_coverage.md'), weight: 1 },
      ],
    },
    stage_10_report_generation: {
      rubrics: [
        { dimension: 'summary_faithfulness', rubricPath: resolve(__dirname, 'rubrics/summary_faithfulness.md'), weight: 1 },
      ],
    },
  },

  gates: {
    stage_3_dependency_classification: ['objects_json_exists', 'objects_json_valid'],
    stage_4_test_plan_creation: ['test_progress_exists'],
    stage_10_report_generation: ['final_report_exists'],
  },
})

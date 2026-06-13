// adapter.mjs — qa-browser-test eval harness adapter (Plan D).
//
// Two evals live here:
//
//  1. T1 trace-replay (DETERMINISTIC, CI) — the detection-logic eval. Replays a recorded
//     corpus of captures + state sequences through the REAL C1/C2/C3 modules. This is the
//     formalized version of the manual probe at
//     docs/2026-06-10-qa-browser-defect-detection/verification/bced4819-t1-replay.mjs.
//     Run it via `node benchmarks/t1.mjs`, the vitest at benchmarks/test/t1Replay.test.mjs,
//     or the `runT1()` export below. It needs no live env — it gates logic, not isolation.
//
//  2. Pipeline-artifact eval (stages 3–5, 10) — "does the pipeline emit good artifacts?".
//     This one needs a live agent runtime (stage 4/5/10 are LLM-driven) and live browser
//     (stages 6–9, excluded), so it is T2 territory — blocked on a pinned defective MSTR
//     build (see docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md). `runStage` therefore
//     has a real subprocess path gated behind QA_BROWSER_EVAL_LIVE=1 and, by default, returns
//     an EXPLICIT deferral marker (never a silent ok:true) so a default run is honestly a
//     wiring smoke-check, not a measurement.

import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter, builtInChecks } from '../../../lib/eval-harness/index.mjs'
import { runT1Corpus } from './t1Replay.mjs'
import { t1Corpus } from './fixtures/t1-corpus.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const defaultCasesPath = resolve(__dirname, 'cases.json')

// Surface the T1 trace-replay harness through the adapter (design §6.10 "replace the stub").
export { replayC3, replayC1, evaluateCase, runT1Corpus } from './t1Replay.mjs'
export { t1Corpus } from './fixtures/t1-corpus.mjs'

// Run the full deterministic T1 corpus. Returns the corpus report (pass + per-case results).
export function runT1() {
  return runT1Corpus(t1Corpus)
}

// Honest stage runner for the pipeline-artifact eval. Never a silent ok:true — every
// non-deterministic stage carries an EXPLICIT `deferred` marker:
//   - default mode  → ok:true + 'requires-live-agent-runtime' (a wiring smoke-check; the
//     real arbiter is the artifact guardrails, which read actual files in runDir)
//   - LIVE mode requested (QA_BROWSER_EVAL_LIVE=1) → ok:false + 'live-stage-entrypoint-not-wired',
//     because the per-stage real CLI invocations are NOT yet mapped. Mapping each stageId to its
//     actual entrypoint + fixture inputs is a live-agent-session task (the pipeline stages are
//     LLM/browser-driven; T2 territory — see SKIPPED.md). We report this honestly rather than
//     spawning a command that cannot run.
export function runBrowserTestStage({ stageId, env = {} }) {
  if (env.QA_BROWSER_EVAL_LIVE !== '1') {
    return { ok: true, durationMs: 0, deferred: 'requires-live-agent-runtime', stageId }
  }
  return { ok: false, durationMs: 0, deferred: 'live-stage-entrypoint-not-wired', stageId }
}

const ARTIFACT_CHECKS = {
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

export const adapter = defineAdapter({
  name: 'qa-browser-test',
  version: '0.1.0',

  stages: [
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

  // De-stubbed: delegates to runBrowserTestStage. Every result carries an explicit `deferred`
  // marker (never a silent ok:true). The deterministic detection eval is the T1 harness above.
  runStage: async ({ stageId, env }) => runBrowserTestStage({ stageId, env }),

  guardrails: ARTIFACT_CHECKS,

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

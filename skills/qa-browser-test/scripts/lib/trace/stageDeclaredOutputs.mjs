import { join } from 'node:path'
import { legacyObjectsManifestFile } from '../object-provisioning/objectsRepository.mjs'
import { classifierArchivedOutputPath } from '../object-provisioning/classifierPromotion.mjs'
import { legacyPlannerOutputFile } from '../progress-tracking/progressRepository.mjs'
import { legacyReviewResultFile, reviewResultSummaryFile } from '../review/shardedReviewStage.mjs'

const optional = (path) => ({ path, declared: false })

const v3Outputs = (stage, runDir) => {
  const outputs = {
    dependency_classification: () => [
      optional(join(runDir, 'objects_to_create', 'manifest.json')),
      optional(classifierArchivedOutputPath(runDir)),
      optional(join(runDir, 'context', 'inventory_reuse_manifest.json')),
    ],
    test_plan: () => [optional(join(runDir, 'coverage_execution_manifest.json'))],
    review: () => [],
    user_plan_approval: () => [optional(join(runDir, 'v3_user_feedback.md'))],
    object_creation: () => [optional(join(runDir, 'objects_to_create', 'manifest.json'))],
    execution: () => [
      ...OUTPUTS.execution(runDir),
      optional(join(runDir, 'context', 'lane_account_selection.json')),
      optional(join(runDir, 'lane_auth.json')),
    ],
  }
  return Object.hasOwn(outputs, stage) ? outputs[stage]() : null
}

const v2Outputs = (stage, runDir) => {
  const outputs = {
    dependency_classification: () => [
      optional(join(runDir, 'objects_to_create', 'manifest.json')),
      optional(classifierArchivedOutputPath(runDir)),
      optional(join(runDir, 'context', 'inventory_reuse_manifest.json')),
    ],
    test_plan: () => [
      optional(join(runDir, 'coverage_execution_manifest.json')),
      optional(join(runDir, 'test_progress', 'manifest.json')),
    ],
    review: () => [optional(reviewResultSummaryFile(runDir))],
    user_plan_approval: () => [optional(join(runDir, 'user_approval_result.json'))],
    object_creation: () => [optional(join(runDir, 'objects_to_create', 'manifest.json'))],
    execution: () => ['execution_scope.json', 'knowledge_feedback_results.json']
      .map((path) => optional(join(runDir, path))),
  }
  return Object.hasOwn(outputs, stage) ? outputs[stage]() : null
}

const OUTPUTS = {
  init: (runDir) => [
    ...['task.json', 'run.json', 'context/environment.json'].map((path) => join(runDir, path)),
    optional(join(runDir, 'context', 'browser_preflight.json')),
    optional(join(runDir, 'context', 'playwright.config.json')),
  ],
  dependency_classification: (runDir) => [
    optional(legacyObjectsManifestFile(runDir)), optional(join(runDir, 'objects_to_create', 'manifest.json')),
    optional(join(runDir, 'objects_audit_report.md')), optional(classifierArchivedOutputPath(runDir)),
  ],
  profile_collection: (runDir) => [optional(join(runDir, 'profiles_snapshot.json'))],
  test_plan: (runDir) => [
    optional(join(runDir, 'coverage_execution_manifest.json')), optional(legacyPlannerOutputFile(runDir)),
    optional(join(runDir, 'test_progress', 'manifest.json')),
  ],
  review: (runDir) => [
    optional(legacyReviewResultFile(runDir)), optional(reviewResultSummaryFile(runDir)),
    optional(join(runDir, 'review_block.json')), optional(join(runDir, 'gate_block.json')),
  ],
  user_plan_approval: (runDir) => [
    optional(join(runDir, 'user_approval_result.json')), optional(join(runDir, 'v3_user_feedback.md')),
  ],
  object_creation: (runDir) => [
    optional(legacyObjectsManifestFile(runDir)), optional(join(runDir, 'objects_to_create', 'manifest.json')),
  ],
  execution: (runDir) => [
    'execution_scope.json', 'coverage_v3_unit_journal.json', 'coverage_v3_metrics.json',
    'knowledge_feedback_results.json',
  ].map((path) => optional(join(runDir, path))),
  knowledge_save: (runDir) => [{ path: join(runDir, 'run.json'), declared: true }],
  final_report: (runDir) => [
    { path: join(runDir, 'final_report.md'), declared: true }, optional(join(runDir, 'run_usage.json')),
  ],
  repro_report: (runDir) => [
    optional(join(runDir, 'reverification_report.md')), optional(join(runDir, 'reverification_data.json')),
  ],
  suggestion_generation: (runDir) => [optional(join(runDir, 'improvement_suggestions.md'))],
  github_issues: (runDir) => [
    { path: join(runDir, 'github_issues_filed.json'), declared: true },
    optional(join(runDir, 'product_defects_triage.json')), optional(join(runDir, 'product_defects_filed.json')),
  ],
}

export const declaredOutputsFor = (stage, runDir, { contractVersion = null } = {}) => {
  const versioned = contractVersion === 3
    ? v3Outputs(stage, runDir)
    : contractVersion === 2 ? v2Outputs(stage, runDir) : null
  if (versioned !== null) return versioned
  return Object.hasOwn(OUTPUTS, stage) ? OUTPUTS[stage](runDir) : []
}

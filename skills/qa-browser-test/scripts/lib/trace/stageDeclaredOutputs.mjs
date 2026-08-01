import { join } from 'node:path'
import { legacyObjectsManifestFile } from '../object-provisioning/objectsRepository.mjs'
import { classifierArchivedOutputPath } from '../object-provisioning/classifierPromotion.mjs'
import { legacyPlannerOutputFile } from '../progress-tracking/progressRepository.mjs'
import { legacyReviewResultFile, reviewResultSummaryFile } from '../review/shardedReviewStage.mjs'

const optional = (path) => ({ path, declared: false })

const OUTPUTS = {
  init: (runDir) => ['task.json', 'run.json', 'context/environment.json'].map((path) => join(runDir, path)),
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

export const declaredOutputsFor = (stage, runDir) => (
  Object.hasOwn(OUTPUTS, stage) ? OUTPUTS[stage](runDir) : []
)

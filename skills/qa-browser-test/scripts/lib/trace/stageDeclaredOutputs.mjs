import { join } from 'node:path'
import { legacyObjectsManifestFile } from '../object-provisioning/objectsRepository.mjs'
import { classifierArchivedOutputPath } from '../object-provisioning/classifierPromotion.mjs'
import { legacyPlannerOutputFile } from '../progress-tracking/progressRepository.mjs'
import { legacyReviewResultFile, reviewResultSummaryFile } from '../review/shardedReviewStage.mjs'

const optional = (path) => ({ path, declared: false })

const testObjectGateOutputs = (runDir) => [
  optional(join(runDir, 'spawn_manifest_test_objects.json')),
  optional(join(runDir, 'test_objects_decisions.json')),
]

const artifact = (path, artifactState, applicabilityReason, activationCondition, impact) => ({
  path,
  declared: artifactState === 'missing_required',
  artifact_state: artifactState,
  applicability_reason: applicabilityReason,
  activation_condition: activationCondition,
  impact,
})

const structuredV3 = (entry, stage) => {
  if (entry?.artifact_state) return entry
  const path = entry?.path ?? entry
  const required = entry?.declared === true || typeof entry === 'string'
  return artifact(
    path,
    required ? 'missing_required' : 'not_supplied',
    required ? `${stage} requires this artifact under coverage contract v3` : `${stage} produces this artifact only on its activating branch`,
    `coverage contract v3 ${stage} output contract`,
    required ? `the ${stage} contract cannot be proven without it` : `none when the optional ${stage} branch is inactive`,
  )
}

const v3FeedbackOutput = (runDir, activations) => activations.skipConfirm === true
    ? artifact(
        join(runDir, 'v3_user_feedback.md'),
        'skipped',
        'no feedback was solicited because --skip-confirm accepted the frozen manifest',
        'coverage contract v3 approval is rejected with operator feedback',
        'none; the accepted frozen-manifest digest is recorded on the stage instead',
      )
    : activations.feedbackRejected === true
      ? artifact(
          join(runDir, 'v3_user_feedback.md'),
          'missing_required',
          'operator rejection activated the required v3 feedback artifact',
          'coverage contract v3 approval is rejected with operator feedback',
          'regeneration cannot proceed without the operator feedback captured here',
        )
      : artifact(
        join(runDir, 'v3_user_feedback.md'),
        'not_supplied',
        'feedback is produced only when the operator rejects the frozen manifest',
        'coverage contract v3 approval is rejected with operator feedback',
        'none while the snapshot is approved or awaiting a decision',
      )

const v3Outputs = (stage, runDir, activations = {}) => {
  const feedback = v3FeedbackOutput(runDir, activations)
  const outputs = {
    dependency_classification: () => [
      optional(join(runDir, 'objects_to_create', 'manifest.json')),
      optional(classifierArchivedOutputPath(runDir)),
      optional(join(runDir, 'context', 'inventory_reuse_manifest.json')),
      artifact(
        join(runDir, 'objects_audit_report.md'),
        'not_applicable',
        'objects_audit_report.md is a legacy v1/v2 seed-audit artifact',
        'legacy v1/v2 dependency classification with seed audit enabled',
        'none; v3 uses the canonical object manifest and inventory-reuse evidence',
      ),
      artifact(
        legacyObjectsManifestFile(runDir),
        'not_applicable',
        'objects_to_create.json is the legacy v1 object manifest',
        'legacy v1 dependency classification',
        'none; v3 uses objects_to_create/manifest.json',
      ),
    ],
    test_plan: () => [optional(join(runDir, 'coverage_execution_manifest.json'))],
    test_objects_manifest: () => OUTPUTS.test_objects_manifest(runDir),
    review: () => [],
    user_plan_approval: () => [feedback, ...testObjectGateOutputs(runDir)],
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
    test_objects_manifest: () => OUTPUTS.test_objects_manifest(runDir),
    review: () => [optional(reviewResultSummaryFile(runDir))],
    user_plan_approval: () => [
      optional(join(runDir, 'user_approval_result.json')),
      ...testObjectGateOutputs(runDir),
    ],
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
  test_objects_manifest: (runDir) => [
    optional(join(runDir, 'test_objects_manifest.json')),
    optional(join(runDir, 'test_objects_manifest.md')),
  ],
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
    ...testObjectGateOutputs(runDir),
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

export const declaredOutputsFor = (stage, runDir, { contractVersion = null, activations = {} } = {}) => {
  const versioned = contractVersion === 3
    ? v3Outputs(stage, runDir, activations)
    : contractVersion === 2 ? v2Outputs(stage, runDir) : null
  if (contractVersion === 3) {
    const selected = versioned ?? (Object.hasOwn(OUTPUTS, stage) ? OUTPUTS[stage](runDir) : [])
    return selected.map((entry) => structuredV3(entry, stage))
  }
  if (versioned !== null) return versioned
  return Object.hasOwn(OUTPUTS, stage) ? OUTPUTS[stage](runDir) : []
}

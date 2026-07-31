import {
  SPAWN_MANIFEST_EXEC_BATCH,
  SPAWN_MANIFEST_OBJECTS,
  SPAWN_MANIFEST_STANDALONE,
} from './shared.mjs'

export const executionRules = [
  [/^objects\/[^/]+\/(result|meta|usage)\.json$/, () => ({
    stageId: 'stage5',
    typeLabel: 'Per-object creation artifact (subagent result / orchestrator commit metadata / token usage)',
    agentHint: 'qa-object-creator',
    promptRef: SPAWN_MANIFEST_OBJECTS,
  })],
  [/^objects\/[^/]+\/\.findings_before$/, () => ({
    stageId: 'stage5',
    typeLabel: 'Pre-dispatch findings-count marker (used to detect newly captured strategy-test findings after this unit)',
    agentHint: 'qa-object-creator',
    promptRef: SPAWN_MANIFEST_OBJECTS,
  })],
  [/^objects\/[^/]+\/screenshots\/.+/, () => ({
    stageId: 'stage5',
    typeLabel: 'Object-creation screenshot evidence',
    agentHint: 'qa-object-creator',
    promptRef: SPAWN_MANIFEST_OBJECTS,
  })],
  [/^test-data\/.+/, () => ({
    stageId: 'stage5',
    typeLabel: 'Standalone test-data file created by qa-standalone-file-creator (no objects/<name>/result.json)',
    agentHint: 'qa-standalone-file-creator',
    promptRef: SPAWN_MANIFEST_STANDALONE,
  })],
  [/^spawn_manifest_objects\.json$/, () => ({
    stageId: 'stage5',
    typeLabel: 'Dispatch manifest for qa-object-creator (one request per object, shared file)',
    agentHint: 'qa-object-creator',
    promptRef: '',
  })],
  [/^spawn_manifest_standalone_files\.json$/, () => ({
    stageId: 'stage5',
    typeLabel: 'Dispatch manifest for qa-standalone-file-creator',
    agentHint: 'qa-standalone-file-creator',
    promptRef: '',
  })],
  [/^\.stage5_tasks\/.+\.md$/, () => ({
    stageId: 'stage5',
    typeLabel: 'Persisted per-object dispatch task text (v1 run layout)',
    agentHint: 'qa-object-creator',
    promptRef: '',
  })],

  // == Stage 6: Test Execution =========================================================
  // v3 coverage-contract campaigns: scenario dir and spawn manifest share the
  // same literal `campaign_<hash>:<variant>` token — a real on-disk 1:1, not a
  // fabricated one. Must be checked before the generic scenarios/ rules below.
  [/^scenarios\/(campaign_[0-9a-f]+:[^/]+)\/(result|meta|usage)\.json$/, (match) => ({
    stageId: 'stage6',
    typeLabel: 'Per-unit v3 execution artifact (subagent result / orchestrator commit metadata / token usage)',
    agentHint: 'qa-scenario-executor',
    promptRef: `spawn_manifest_exec_${match[1]}.json`,
  })],
  [/^scenarios\/(campaign_[0-9a-f]+:[^/]+)\/\.findings_before$/, (match) => ({
    stageId: 'stage6',
    typeLabel: 'Pre-dispatch findings-count marker',
    agentHint: 'qa-scenario-executor',
    promptRef: `spawn_manifest_exec_${match[1]}.json`,
  })],
  [/^scenarios\/(campaign_[0-9a-f]+:[^/]+)\/check_journal\.json$/, (match) => ({
    stageId: 'stage6',
    typeLabel: "Per-check journal (mark-check appends) that deriveCheckResults reads to build this unit's check_results[]",
    agentHint: 'qa-scenario-executor',
    promptRef: `spawn_manifest_exec_${match[1]}.json`,
  })],
  [/^scenarios\/(campaign_[0-9a-f]+:[^/]+)\/screenshots\/.+/, (match) => ({
    stageId: 'stage6',
    typeLabel: 'v3 execution-unit screenshot evidence',
    agentHint: 'qa-scenario-executor',
    promptRef: `spawn_manifest_exec_${match[1]}.json`,
  })],
  [/^scenarios\/[^/]+\/attempts\/\d+\/result\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Per-attempt retry result (legacy multi-attempt scenario execution)',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^scenarios\/[^/]+\/(result|meta|usage)\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Per-scenario execution artifact (subagent result / orchestrator commit metadata / token usage)',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^scenarios\/[^/]+\/\.findings_before$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Pre-dispatch findings-count marker',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^scenarios\/[^/]+\/network-evidence\.txt$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Captured network evidence for the scenario',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^scenarios\/[^/]+\/screenshots\/.+/, () => ({
    stageId: 'stage6',
    typeLabel: 'Scenario-execution screenshot evidence',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^screenshots\/.+/, () => ({
    stageId: 'stage6',
    typeLabel: 'Root-level screenshot capture outside the documented per-scenario / `_orphan_screenshots/<timestamp>/` layout (observed stray capture location in the v1 monolith run, not one of auditScreenshots’ documented sweep patterns)',
    agentHint: 'qa-scenario-executor',
    promptRef: SPAWN_MANIFEST_EXEC_BATCH,
  })],
  [/^_orphan_screenshots\/.+/, () => ({
    stageId: 'stage6',
    typeLabel: 'Orphaned screenshot swept into the documented timestamped holding area',
    agentHint: '',
    promptRef: '',
  })],
  [/^coverage_v3_unit_journal\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Append-only v3 unit journal — aggregateV3Run derives every tally from this',
    agentHint: 'qa-scenario-executor',
    promptRef: '',
  })],
  [/^quarantined_scenarios\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Materialized units found outside the frozen manifest’s set (never silently dropped)',
    agentHint: '',
    promptRef: '',
  })],
  [/^knowledge_feedback_results\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Terminal v3 campaign knowledge-feedback results (allowlisted fields, secret-scanned)',
    agentHint: '',
    promptRef: '',
  })],
  [/^spawn_manifest_exec_campaign_.+\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Per-campaign v3 dispatch manifest (master unit or a mandatory/budget canary)',
    agentHint: 'qa-scenario-executor',
    promptRef: '',
  })],
  [/^spawn_manifest_exec_batch\.json$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Shared dispatch manifest for a batch of scenario executions (legacy v1/v2 path; overwritten per batch)',
    agentHint: 'qa-scenario-executor',
    promptRef: '',
  })],
  [/^\.stage6_tasks\/.+\.md$/, () => ({
    stageId: 'stage6',
    typeLabel: 'Persisted per-scenario dispatch task text (v1 run layout)',
    agentHint: 'qa-scenario-executor',
    promptRef: '',
  })],

  // == Stage 7: Knowledge Save ===========================================================
]

import { CROSS_STAGE } from './shared.mjs'

export const initRules = [
  [/^context\/(environment\.json|qa_plan_input\.md)$/, () => ({
    stageId: 'stage1',
    typeLabel: 'Init context copy (environment slots / seed QA plan)',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/qa_execution_contract\.json$/, () => ({
    stageId: 'stage1',
    typeLabel: 'Planner Execution Contract v3 sidecar, copied into context/ at Stage 1',
    agentHint: '',
    promptRef: '',
  })],
  [/^task\.json$/, () => ({
    stageId: 'stage1',
    typeLabel: 'Workflow state ledger (stage status, resume point)',
    agentHint: '',
    promptRef: '',
  })],
  [/^run\.json$/, () => ({
    stageId: 'stage1',
    typeLabel: 'Run state ledger (strategy_test_run_dir, timestamps)',
    agentHint: '',
    promptRef: '',
  })],

  // == Stage 2: Dependency Classification =======================================
  [/^objects_to_create\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'LEGACY monolith object-creation manifest (pre-ADR-0027 / v1 runs)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_to_create\.seed(\.normalized)?\.json$/, (match) => ({
    stageId: 'stage2',
    typeLabel: `Seeded objects_to_create.json${match[1] ? ' (normalized)' : ''} (hand-authored --objects-to-create input, pre/post normalization)`,
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_audit_report\.md$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Dependency-classifier audit report (audit + enrich path over a seeded manifest)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_to_create\/manifest\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Canonical object store manifest (collection order, shard index)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_to_create\/metadata\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Canonical object store metadata (seed_metadata)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_to_create\/shards\/.+\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Canonical object store shard (strategy_objects / standalone_files / iteration_fixture_bindings)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^derived\/objects_to_create\.[0-9a-f]+\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Immutable content-addressed snapshot of the canonical object store (ADR 0027) — every cross-stage consumer reads this, never the mutable root',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^archive\/objects_to_create\.v1\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Exact source bytes of the legacy objects_to_create.json monolith, archived after ADR 0027 canonicalization verified',
    agentHint: '',
    promptRef: '',
  })],
  [/^spawn_manifest_dep_classifier\.json$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Dispatch manifest for qa-dep-classifier',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^\.task_dep_classifier\.md$/, () => ({
    stageId: 'stage2',
    typeLabel: 'Persisted dispatch task text for qa-dep-classifier (v1 run layout)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],

  // == Stage 2.5: Profile Collection ============================================
]

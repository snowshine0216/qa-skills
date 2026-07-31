export const planRules = [
  [/^profiles_snapshot\.json$/, () => ({
    stageId: 'stage2_5',
    typeLabel: 'Collected/confirmed profile field snapshot',
    agentHint: '',
    promptRef: '',
  })],
  [/^spawn_manifest_profiles\.json$/, () => ({
    stageId: 'stage2_5',
    typeLabel: 'Dispatch manifest for profile-field collection',
    agentHint: '',
    promptRef: '',
  })],

  // == Stage 3: Test Plan Creation ===============================================
  [/^coverage_execution_manifest\.json$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Frozen, content-hashed execution manifest (coverage-contract v2/v3)',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^coverage_contract_shadow\.json$/, () => ({
    stageId: 'stage3',
    typeLabel: 'v3 shadow-mode frozen manifest, kept only for comparison against legacy execution',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^test_progress\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'LEGACY monolithic test plan (pre-ADR-0027 v2 runs; ALL v1 runs)',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^test_progress\/header\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Canonical test-progress store: static header fragment',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^test_progress\/manifest\.json$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Canonical test-progress store manifest (unit order + shard membership)',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^test_progress\/shards\/.+\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Canonical test-progress shard (<= 40 units / 24 KiB target, `<!-- unit: id -->` fragments)',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^derived\/test_progress\.[0-9a-f]+\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Immutable content-addressed snapshot of the canonical test-progress store (ADR 0027) — every cross-stage consumer reads this, never the mutable root',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^archive\/test_progress\.v1\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Exact source bytes of the legacy test_progress.md monolith, archived after ADR 0027 canonicalization verified',
    agentHint: '',
    promptRef: '',
  })],
  [/^archive\/run-artifact-migration\.json$/, () => ({
    stageId: 'stage3',
    typeLabel: 'ADR 0027 migration verification evidence (covers both objects_to_create/ and test_progress/ canonicalization)',
    agentHint: '',
    promptRef: '',
  })],
  [/^spawn_manifest_test_plan\.json$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Dispatch manifest for qa-test-planner',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],
  [/^\.task_test_planner\.md$/, () => ({
    stageId: 'stage3',
    typeLabel: 'Persisted dispatch task text for qa-test-planner (v1 run layout)',
    agentHint: 'qa-test-planner',
    promptRef: '',
  })],

  // == Stage 4: Review ============================================================
  [/^review_result\.md$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Review result (v1 legacy root artifact / v2 derived human summary)',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],
  [/^review_feedback\.md$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Reviewer feedback detail backing review_result.md',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],
  [/^reviews\/test-plan\/.+\.json$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Per-target review JSON (v2 canonical: header.json / <shard>.json)',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],
  [/^review_exhaustion_result\.json$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Three-choice operator gate result (retry_batch / proceed_at_risk / stop) after the rewrite-round budget is exhausted',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],
  [/^spawn_manifest_review\.json$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Dispatch manifest for qa-test-reviewer',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],
  [/^\.task_reviewer\.md$/, () => ({
    stageId: 'stage4',
    typeLabel: 'Persisted dispatch task text for qa-test-reviewer (v1 run layout)',
    agentHint: 'qa-test-reviewer',
    promptRef: '',
  })],

  // == Stage 4.5: User Plan Approval ================================================
  [/^user_approval_result\.json$/, () => ({
    stageId: 'stage4_5',
    typeLabel: 'Digest-bound plan approval result',
    agentHint: '',
    promptRef: '',
  })],
  [/^user_approval_result\.stale\.[0-9a-f]+\.json$/, () => ({
    stageId: 'stage4_5',
    typeLabel: 'Superseded approval result (digest no longer matches the current snapshot)',
    agentHint: '',
    promptRef: '',
  })],
  [/^spawn_manifest_user_approval\.json$/, () => ({
    stageId: 'stage4_5',
    typeLabel: 'Dispatch manifest for the user-plan-approval gate',
    agentHint: '',
    promptRef: '',
  })],

  // == Stage 5: Object Creation ======================================================
]

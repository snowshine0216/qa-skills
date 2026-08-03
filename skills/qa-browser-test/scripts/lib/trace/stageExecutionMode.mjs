// Pure execution-mode records for contract-sensitive qa-browser-test stages.
// These describe what the stage actually does; they never infer an agent call
// from the absence of deterministic artifacts or from files on disk.

const record = (executionMode, executionModeReason, expectedLlmCalls, executionSteps, extra = {}) => ({
  execution_mode: executionMode,
  execution_mode_reason: executionModeReason,
  expected_llm_calls: expectedLlmCalls,
  execution_steps: executionSteps.map((step) => ({ ...step })),
  ...extra,
})

const projectionCounts = (manifest) => ({
  campaigns: manifest?.expected_counts?.campaigns ?? manifest?.campaigns?.length ?? 0,
  checks: manifest?.expected_counts?.checks ?? manifest?.checks?.length ?? 0,
  scenarios: manifest?.expected_counts?.units ?? manifest?.execution_units?.length ?? 0,
})

export function deterministicProjectionMode(manifest) {
  return record(
    'deterministic_projection',
    'coverage-contract v3 is authoritative, so S4 validates and projects it without a planner LLM',
    0,
    [
      { name: 'execution_contract_ingest' },
      { name: 'schema_digest_validation' },
      { name: 'manifest_freeze' },
      { name: 'scenario_projection', counts: projectionCounts(manifest) },
    ],
  )
}

export function deterministicIntegrityReviewMode() {
  return record(
    'deterministic_integrity_review',
    'coverage-contract v3 has no editable planner prose; S5 runs rollout and frozen-manifest integrity gates',
    0,
    [{ name: 'rollout_mode_gate' }, { name: 'frozen_manifest_integrity_gate' }],
  )
}

export function skippedOperatorGateMode(snapshotSha256) {
  return record(
    'operator_gate_skipped',
    '--skip-confirm accepted the frozen coverage-contract v3 snapshot without soliciting operator feedback',
    0,
    [{ name: 'skip_confirm_snapshot_acceptance', snapshot_sha256: snapshotSha256 }],
    { accepted_snapshot_sha256: snapshotSha256 },
  )
}

export function operatorGateMode() {
  return record(
    'operator_gate',
    'S6 waits for an operator decision bound to the frozen coverage-contract v3 snapshot',
    0,
    [{ name: 'operator_snapshot_approval' }],
  )
}

export function objectCreationMode({ creatorCalls = [], reuseOnly = false } = {}) {
  const calls = creatorCalls.map((call) => ({ ...call }))
  if (reuseOnly) {
    return record(
      'inventory_reuse_skipped',
      'all required objects were satisfied by inventory reuse; this run dispatched no creator',
      0,
      [{ name: 'inventory_reuse', counts: { creator_calls: 0 } }],
      { creator_calls: [] },
    )
  }
  return calls.length === 0
    ? record(
        'deterministic_noop',
        'S7 found no creator work and no inventory-reuse-only disposition; no creator call was made',
        0,
        [{ name: 'object_creation_noop', counts: { creator_calls: 0 } }],
        { creator_calls: [] },
      )
    : record(
        'agent_dispatch',
        'this run dispatched object creators for inventory gaps',
        calls.length,
        [{ name: 'object_creator_dispatch', counts: { creator_calls: calls.length } }],
        { creator_calls: calls },
      )
}

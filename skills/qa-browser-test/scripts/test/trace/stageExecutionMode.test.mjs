import { describe, expect, it } from 'vitest'
import {
  deterministicIntegrityReviewMode,
  deterministicProjectionMode,
  objectCreationMode,
  skippedOperatorGateMode,
  operatorGateMode,
} from '../../lib/trace/stageExecutionMode.mjs'

describe('contract-sensitive stage execution modes', () => {
  it('describes deterministic v3 projection with literal operation names and counts', () => {
    expect(deterministicProjectionMode({
      expected_counts: { campaigns: 2, checks: 5, units: 3 },
    })).toEqual({
      execution_mode: 'deterministic_projection',
      execution_mode_reason: 'coverage-contract v3 is authoritative, so S4 validates and projects it without a planner LLM',
      expected_llm_calls: 0,
      execution_steps: [
        { name: 'execution_contract_ingest' },
        { name: 'schema_digest_validation' },
        { name: 'manifest_freeze' },
        { name: 'scenario_projection', counts: { campaigns: 2, checks: 5, scenarios: 3 } },
      ],
    })
  })

  it('describes deterministic v3 review with no reviewer expected', () => {
    expect(deterministicIntegrityReviewMode()).toMatchObject({
      execution_mode: 'deterministic_integrity_review',
      expected_llm_calls: 0,
      execution_steps: [
        { name: 'rollout_mode_gate' },
        { name: 'frozen_manifest_integrity_gate' },
      ],
    })
  })

  it('carries the exact digest accepted by --skip-confirm', () => {
    expect(skippedOperatorGateMode('abc123')).toMatchObject({
      execution_mode: 'operator_gate_skipped',
      accepted_snapshot_sha256: 'abc123',
      execution_steps: [{ name: 'skip_confirm_snapshot_acceptance', snapshot_sha256: 'abc123' }],
    })
  })

  it('describes interactive approval without pretending the operator is an LLM', () => {
    expect(operatorGateMode()).toMatchObject({
      execution_mode: 'operator_gate',
      expected_llm_calls: 0,
    })
    expect(operatorGateMode().execution_mode_reason).toBeTruthy()
  })

  it('copies creator call records instead of retaining mutable caller state', () => {
    const calls = [{ object_name: 'Dashboard A', attempt: 1 }]
    const mode = objectCreationMode({ creatorCalls: calls })
    calls[0].attempt = 2
    expect(mode.creator_calls).toEqual([{ object_name: 'Dashboard A', attempt: 1 }])
  })
})

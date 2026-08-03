import { describe, expect, it } from 'vitest'
import { resolveExecutionContract, resolveExecutionEvidence } from '../executionContract.mjs'

describe('resolveExecutionContract', () => {
  it('makes an explicit v3 manifest the authoritative dashboard contract', () => {
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 3 },
      sourcePath: '/runs/r/coverage_execution_manifest.json',
      scannedFiles: [],
    })).toEqual({
      version: 3,
      label: 'v3',
      status: 'valid',
      source: '/runs/r/coverage_execution_manifest.json',
      contradictions: [],
    })
  })

  it('fails closed when v3 evidence includes an on-disk v2 progress artifact', () => {
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 3 },
      sourcePath: '/runs/r/coverage_execution_manifest.json',
      scannedFiles: [{ rel_path: 'test_progress.md' }],
    })).toMatchObject({
      version: 3,
      label: 'v3',
      status: 'invalid_mixed',
      contradictions: ['test_progress.md is a legacy artifact but the manifest declares v3'],
    })
  })

  it('fails closed in both directions and reports every incompatible artifact family', () => {
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 3 },
      scannedFiles: [{ rel_path: 'objects_to_create.json' }, { rel_path: 'reviews/test-plan/review_result.md' }],
    }).contradictions).toHaveLength(2)
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 2 },
      scannedFiles: [{ rel_path: 'coverage_v3_metrics.json' }, { rel_path: 'v3_user_feedback.md' }],
    })).toMatchObject({ version: 2, status: 'invalid_mixed', contradictions: expect.any(Array) })
  })
})

describe('resolveExecutionEvidence', () => {
  it('joins task-persisted stage execution with artifact applicability emitted by the trace', () => {
    const traceRecords = [{
      kind: 'stage', stage: 'test_plan', attempt: 1, lifecycle: 'close',
    }, {
      kind: 'io', stage: 'user_plan_approval', attempt: 1, path: '/run/v3_user_feedback.md',
      artifact_state: 'skipped',
      applicability_reason: 'no feedback was solicited because --skip-confirm accepted the frozen manifest',
      activation_condition: 'coverage contract v3 approval is rejected with operator feedback',
      impact: 'none; the accepted frozen-manifest digest is recorded on the stage instead',
    }]
    const taskJson = { stages: {
      test_plan: {
        status: 'completed', execution_mode: 'deterministic_projection',
        execution_mode_reason: 'coverage-contract v3 is authoritative', expected_llm_calls: 0,
        execution_steps: [{ name: 'manifest_freeze' }, { name: 'scenario_projection', counts: { scenarios: 23 } }],
      },
    } }

    expect(resolveExecutionEvidence({ traceRecords, taskJson })).toEqual({
      stages: [{
        key: 'test_plan::1', stage: 'test_plan', attempt: 1,
        execution_mode: 'deterministic_projection',
        execution_mode_reason: 'coverage-contract v3 is authoritative',
        expected_llm_calls: 0,
        execution_steps: [{ name: 'manifest_freeze' }, { name: 'scenario_projection', counts: { scenarios: 23 } }],
      }],
      artifacts: [{
        path: '/run/v3_user_feedback.md', artifact_state: 'skipped',
        applicability_reason: 'no feedback was solicited because --skip-confirm accepted the frozen manifest',
        activation_condition: 'coverage contract v3 approval is rejected with operator feedback',
        impact: 'none; the accepted frozen-manifest digest is recorded on the stage instead',
      }],
    })
  })

  it('ignores malformed nested task stages instead of crashing the dashboard', () => {
    const taskJson = { stages: {
      test_plan: null,
      review: 'completed',
      user_plan_approval: 7,
      object_creation: ['not', 'a', 'stage'],
      execution: {
        status: 'completed', execution_mode: 'agent_dispatch',
        execution_mode_reason: 'one unit was dispatched', expected_llm_calls: 1,
        execution_steps: [{ name: 'scenario_execution' }],
      },
    } }

    expect(() => resolveExecutionEvidence({ taskJson })).not.toThrow()
    expect(resolveExecutionEvidence({ taskJson }).stages).toEqual([{
      key: 'execution::1', stage: 'execution', attempt: 1,
      execution_mode: 'agent_dispatch', execution_mode_reason: 'one unit was dispatched',
      expected_llm_calls: 1, execution_steps: [{ name: 'scenario_execution' }],
    }])
  })
})

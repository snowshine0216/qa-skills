import { describe, expect, it } from 'vitest'
import { validateChildReceipts, validateOrchestratorReceipt } from '../../lib/campaign/orchestratorReceipt.mjs'

const commit = '1'.repeat(40)
const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const receipt = () => ({ schema_version: 1, runtime: 'codex', model: 'gpt-5.6-sol', reasoning_effort: 'high', model_source: 'parent_attested_runtime', ...identity, qpo_commit: commit, session_started_at: '2026-08-09T00:00:00.000Z' })

describe('orchestrator receipt', () => {
  it('requires exact Sol/high attestation and recursively freezes its result', () => {
    const result = validateOrchestratorReceipt(receipt(), { identity, qpoCommit: commit })
    expect(result.ok).toBe(true)
    expect(Object.isFrozen(result.failures)).toBe(true)
  })

  it('does not allow a per-call child-registry substitute to forge validation', async () => {
    const result = await validateChildReceipts([{ outputPath: '/out.md', agentId: 'phase1', agentName: 'qa-evidence-jira', runtime: 'codex' }], { resolveRuntimeAgentModel: async () => ({ receiptStatus: 'validated', modelSource: 'dispatch_receipt' }) })
    expect(result.ok).toBe(false)
  })

  it('requires canonical millisecond UTC timestamps', () => {
    for (const session_started_at of ['2026-08-09', '2026-08-09T08:00:00+08:00', 'August 9, 2026']) {
      expect(validateOrchestratorReceipt({ ...receipt(), session_started_at }, { identity, qpoCommit: commit }).ok).toBe(false)
    }
  })
})

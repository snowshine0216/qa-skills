import { describe, expect, it } from 'vitest'
import { verifyRecords } from '../lib/verification.mjs'

const digest = 'd'.repeat(64)
const row = (arm, used, budget) => ({
  run: { experiment: { experiment_id: 'qpo-ablation-v4', arm_id: arm, source_snapshot_sha256: digest, subagent_calls_used: used, subagent_budget: budget } },
  score: { score_status: 'unscored' },
  report: { completeness: { verdict: 'pass' } },
})

describe('v4 experiment verification', () => {
  it('requires three arms, one digest, passing traces, and a four-call dynamic ceiling', () => {
    expect(verifyRecords([row('control', 20, null), row('template-only', 1, 1), row('dynamic-lt5', 4, 4)]))
      .toMatchObject({ ok: true, failures: [], source_snapshot_sha256: digest })
    const failed = verifyRecords([row('control', 20, null), row('template-only', 1, 1), row('dynamic-lt5', 5, 4)])
    expect(failed.ok).toBe(false)
    expect(failed.failures).toContain('dynamic-lt5 used 5 subagent calls; maximum is 4')
  })
})

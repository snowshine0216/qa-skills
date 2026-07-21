import { describe, it, expect } from 'vitest'
import { validateCheckpointAudit } from '../lib/checkpointAuditContract.mjs'
import { validateCheckpointDelta } from '../lib/checkpointDeltaContract.mjs'

// Focused unit tests for the checkpoint-audit/checkpoint-delta contracts
// extracted from qaPlanValidators.mjs in Batch 3B (checkpointDelta was the
// 66-line validateCheckpointDelta). Imported from physical home, not the facade.

describe('validateCheckpointAudit', () => {
  it('requires all 17 checkpoints plus the supporting-context checkpoint', () => {
    const result = validateCheckpointAudit('## Checkpoint Summary\n')
    expect(result.failures.some((f) => f.includes('Checkpoint audit is missing Checkpoint 1'))).toBe(true)
    expect(result.failures).toContain('Checkpoint audit is missing supporting_context_and_gap_readiness')
  })

  it('requires a Release Recommendation section', () => {
    const result = validateCheckpointAudit('## Checkpoint Summary\n')
    expect(result.failures).toContain('Release Recommendation is required.')
  })
})

describe('validateCheckpointDelta', () => {
  const VALID = [
    '## Blocking Checkpoint Resolution',
    '| CP-1 | evidence | changed something | resolved |',
    '## Advisory Checkpoint Resolution',
    '| CP-2 | acknowledged |',
    '## Final Disposition',
    '- accept',
  ].join('\n')

  it('passes a well-formed checkpoint delta', () => {
    expect(validateCheckpointDelta(VALID).ok).toBe(true)
  })

  it('flags a blocking checkpoint marked resolved with no recorded change', () => {
    const content = VALID.replace('changed something', 'no change')
    const result = validateCheckpointDelta(content)
    expect(result.failures.some((f) => f.includes('marked resolved without a recorded change'))).toBe(true)
  })

  it('requires reviewer id and reason for an advisory bypass-review entry', () => {
    const content = VALID.replace('| CP-2 | acknowledged |', '| CP-2 | bypass-review |')
    const result = validateCheckpointDelta(content)
    expect(result.failures.some((f) => f.includes('reviewer ID and reason'))).toBe(true)
  })

  it('requires the Final Disposition section', () => {
    const content = VALID.replace('## Final Disposition\n- accept', '')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Final Disposition is required.')
  })
})

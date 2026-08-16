import { describe, it, expect } from 'vitest'
import { validateCheckpointAudit } from '../../lib/reviewContracts/checkpointAuditContract.mjs'
import { validateCheckpointDelta } from '../../lib/reviewContracts/checkpointDeltaContract.mjs'

// Focused unit tests for the checkpoint-audit/checkpoint-delta contracts
// extracted from qaPlanValidators.mjs in Batch 3B (checkpointDelta was the
// 66-line validateCheckpointDelta). Imported from physical home, not the facade.

describe('validateCheckpointAudit', () => {
  const completeAudit = (overrides = {}) => [
    '## Checkpoint Summary',
    '| group | checkpoint | status | evidence | required_action |',
    '| --- | --- | --- | --- | --- |',
    ...Array.from({ length: 17 }, (_, index) => {
      const checkpoint = `Checkpoint ${index + 1}`
      return `| quality | ${checkpoint} | ${overrides[checkpoint] ?? 'pass'} | evidence | none |`
    }),
    `| readiness | supporting_context_and_gap_readiness | ${overrides.supporting ?? 'pass'} | context | none |`,
    ...(overrides.duplicate ? ['| quality | Checkpoint 1 | pass | duplicate evidence | none |'] : []),
    '## Release Recommendation',
    '- ready',
  ].join('\n')

  it('requires all 17 checkpoints plus the supporting-context checkpoint', () => {
    const result = validateCheckpointAudit('## Checkpoint Summary\n')
    expect(result.failures.some((f) => f.includes('Checkpoint audit is missing Checkpoint 1'))).toBe(true)
    expect(result.failures).toContain('Checkpoint audit is missing supporting_context_and_gap_readiness')
  })

  it('requires a Release Recommendation section', () => {
    const result = validateCheckpointAudit('## Checkpoint Summary\n')
    expect(result.failures).toContain('Release Recommendation is required.')
  })

  it.each(['open', 'paas', 'unknown'])('rejects non-contract checkpoint status %s', (status) => {
    const result = validateCheckpointAudit(completeAudit({ 'Checkpoint 3': status }))

    expect(result.failures.join(' ')).toContain(`Checkpoint 3 has invalid status: ${status}`)
  })

  it('rejects duplicate checkpoint identities', () => {
    const result = validateCheckpointAudit(completeAudit({ duplicate: true }))

    expect(result.failures.join(' ')).toContain('Checkpoint audit has duplicate row: Checkpoint 1')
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

  it('requires at least one blocking-checkpoint row or an explicit none marker', () => {
    const content = VALID.replace('| CP-1 | evidence | changed something | resolved |', '')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Blocking Checkpoint Resolution must contain at least one row or explicit none marker.')
  })

  it('flags a blocking checkpoint marked resolved with no recorded change', () => {
    const content = VALID.replace('changed something', 'no change')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('CP-1 is marked resolved without a recorded change.')
  })

  it('requires at least one advisory-checkpoint row or an explicit none marker', () => {
    const content = VALID.replace('| CP-2 | acknowledged |', '')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain(
      '## Advisory Checkpoint Resolution must contain at least one row or explicit none marker.'
    )
  })

  it('requires reviewer id and reason for an advisory bypass-review entry with too few cells', () => {
    const content = VALID.replace('| CP-2 | acknowledged |', '| CP-2 | bypass-review |')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Advisory checkpoint bypass-review entry must include reviewer ID and reason.')
  })

  it('rejects an inline-reason bypass-review status collapsed into one cell', () => {
    const content = VALID.replace('| CP-2 | acknowledged |', '| CP-2 | bypass-review — reason: ok |')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain(
      'Advisory checkpoint bypass-review entry must include reviewer ID and reason in separate cells.'
    )
  })

  it('flags an advisory checkpoint with a non-terminal status', () => {
    const content = VALID.replace('| CP-2 | acknowledged |', '| CP-2 | open |')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain(
      'Advisory checkpoint has non-terminal status: open. Expected: resolved, acknowledged, accepted-risk, or bypass-review.'
    )
  })

  it('requires the Final Disposition section', () => {
    const content = VALID.replace('## Final Disposition\n- accept', '')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Final Disposition is required.')
  })

  it('requires one disposition bullet when the Final Disposition has only a "* " bullet, not "- "', () => {
    const content = VALID.replace('- accept', '* accept')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Final Disposition must contain one disposition bullet.')
  })

  it('flags an invalid disposition token in the Final Disposition', () => {
    const content = VALID.replace('- accept', '- reject')
    const result = validateCheckpointDelta(content)
    expect(result.failures).toContain('Final Disposition has invalid disposition: reject')
  })

  it('rejects Phase 5a as a checkpoint return target', () => {
    const result = validateCheckpointDelta(VALID.replace('- accept', '- return phase5a'))
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Final Disposition has invalid disposition: return phase5a')
  })
})

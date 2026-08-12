import { describe, expect, it } from 'vitest'
import {
  validateCheckpointDeltaOwnership,
  validateCheckpointResolutionConsistency,
} from '../../lib/reviewContracts/checkpointDeltaContract.mjs'

const VALID = [
  '## Blocking Checkpoint Resolution',
  '| finding_id | owner | evidence | required_resolution | change_summary | status |',
  '| --- | --- | --- | --- | --- | --- |',
  '| P5B-CP03 | phase5b | design §integration | add cross-service oracle | added integration oracle | resolved |',
  '## Advisory Checkpoint Resolution',
  '- none',
  '## Final Disposition',
  '- accept',
].join('\n')

describe('Phase 5b checkpoint finding ownership', () => {
  it('accepts stable Phase 5b-owned findings with evidence and a required resolution', () => {
    expect(validateCheckpointDeltaOwnership(VALID)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('accepts an explicit none marker when no blocking findings exist', () => {
    const none = VALID.replace(
      '| finding_id | owner | evidence | required_resolution | change_summary | status |\n| --- | --- | --- | --- | --- | --- |\n| P5B-CP03 | phase5b | design §integration | add cross-service oracle | added integration oracle | resolved |',
      '- none',
    )

    expect(validateCheckpointDeltaOwnership(none)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it.each([
    ['P5B-CP03', 'CP-3', 'canonical checkpoint ID'],
    ['phase5b', 'phase5a', 'owner=phase5b'],
    ['design §integration', '', 'evidence'],
    ['add cross-service oracle', '', 'required resolution'],
  ])('rejects a finding without %s', (original, replacement, failureText) => {
    const result = validateCheckpointDeltaOwnership(VALID.replace(original, replacement))
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain(failureText)
  })

  it('forces every ordinary open finding to self-loop inside Phase 5b', () => {
    const open = VALID
      .replace('added integration oracle | resolved', 'not yet changed | open')
      .replace('- accept', '- return phase5b')
    expect(validateCheckpointDeltaOwnership(open).ok).toBe(true)

    const hidden = open.replace('- return phase5b', '- accept')
    expect(validateCheckpointDeltaOwnership(hidden).failures).toContain(
      'Final Disposition cannot accept while Phase 5b-owned checkpoint findings remain open.',
    )
  })

  it('does not let an incidental none marker hide a non-ownership table shape', () => {
    const malformed = VALID.replace(
      '| P5B-CP03 | phase5b | design §integration | add cross-service oracle | added integration oracle | resolved |',
      '| P5B-CP03 | evidence says none missing | added integration oracle | resolved |',
    )

    expect(validateCheckpointDeltaOwnership(malformed).failures.join(' ')).toContain('exactly 6 columns')
  })

  it('rejects duplicate stable finding IDs', () => {
    const duplicate = VALID.replace(
      '## Advisory Checkpoint Resolution',
      '| P5B-CP03 | phase5b | second evidence | second fix | changed again | resolved |\n## Advisory Checkpoint Resolution',
    )

    expect(validateCheckpointDeltaOwnership(duplicate).failures.join(' ')).toContain('duplicate stable finding ID')
  })

  it('cannot accept by resolving an unrelated finding while the audit still fails a checkpoint', () => {
    const auditRows = Array.from({ length: 17 }, (_, index) => {
      const number = index + 1
      return `| quality | Checkpoint ${number} | ${number === 3 ? 'fail' : 'pass'} | evidence ${number} | ${number === 3 ? 'add cross-service oracle' : 'none'} |`
    })
    const audit = [
      '## Checkpoint Summary',
      '| group | checkpoint | status | evidence | required_action |',
      '| --- | --- | --- | --- | --- |',
      ...auditRows,
      '| readiness | supporting_context_and_gap_readiness | pass | context | none |',
      '## Release Recommendation',
      '- hold until fixed',
    ].join('\n')
    const unrelated = VALID.replaceAll('P5B-CP03', 'P5B-UNRELATED')

    expect(validateCheckpointResolutionConsistency(audit, unrelated).failures.join(' ')).toContain(
      'Checkpoint 3 fails in checkpoint_audit but has no matching P5B-CP03 finding',
    )
    expect(validateCheckpointResolutionConsistency(audit, VALID).failures).toContain(
      'Final Disposition cannot accept while checkpoint_audit still contains failed checkpoints.',
    )
    const openReturn = VALID
      .replace('added integration oracle | resolved', 'pending integration oracle | open')
      .replace('- accept', '- return phase5b')
    expect(validateCheckpointResolutionConsistency(audit, openReturn).ok).toBe(true)
  })

  it('uses the checkpoint identity itself as the canonical stable ID across rounds', () => {
    const renamed = VALID.replaceAll('P5B-CP03', 'P5B-CP03-INTEGRATION')

    expect(validateCheckpointDeltaOwnership(renamed).failures.join(' ')).toContain(
      'canonical checkpoint ID P5B-CP01..P5B-CP17 or P5B-SUPPORTING-CONTEXT',
    )
  })

  it.each(['P5B-CP00', 'P5B-CP18', 'P5B-CP99'])('rejects nonexistent checkpoint identity %s', (findingId) => {
    const outOfRange = VALID.replaceAll('P5B-CP03', findingId)

    expect(validateCheckpointDeltaOwnership(outOfRange).failures.join(' ')).toContain(
      'canonical checkpoint ID P5B-CP01..P5B-CP17 or P5B-SUPPORTING-CONTEXT',
    )
  })
})

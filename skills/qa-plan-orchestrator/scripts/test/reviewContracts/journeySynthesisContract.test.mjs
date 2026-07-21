import { describe, it, expect } from 'vitest'
import {
  parseJourneySynthesisTableRows,
  validateE2EMinimum,
  validateJourneySynthesisTablePresent,
  validateJourneySynthesisTablePreservation,
} from '../../lib/reviewContracts/journeySynthesisContract.mjs'

// Focused unit tests for the journey-synthesis contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 60-line validateE2EMinimum).
// Imported from physical home, not the facade.

describe('parseJourneySynthesisTableRows', () => {
  it('parses a data row and skips the header/separator rows', () => {
    const section = [
      '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source |',
      '| --- | --- | --- | --- | --- |',
      '| Login | A > B | A > C | A > D | context.md |',
    ].join('\n')
    const rows = parseJourneySynthesisTableRows(section)
    expect(rows).toEqual([{
      journey_name: 'Login', happy_path_chain: 'A > B', interruption_chain: 'A > C',
      recovery_chain: 'A > D', evidence_source: 'context.md', na_justification: '',
    }])
  })
})

describe('validateE2EMinimum', () => {
  it('fails a user-facing plan with no EndToEnd section and no deep XMindMark bullets', () => {
    const result = validateE2EMinimum('- Core Functional Flows\n- Other')
    expect(result.ok).toBe(false)
  })

  it('passes a non_user_facing plan without EndToEnd when the omission is justified', () => {
    const content = '- Out of Scope / Assumptions\n    - non-user-facing background job, no UI'
    const result = validateE2EMinimum(content, { featureClassification: 'non_user_facing' })
    expect(result.ok).toBe(true)
  })

  it('fails a non_user_facing plan without EndToEnd when no justification is given', () => {
    const content = '- Out of Scope / Assumptions\n    - nothing relevant'
    const result = validateE2EMinimum(content, { featureClassification: 'non_user_facing' })
    expect(result.ok).toBe(false)
  })
})

describe('validateJourneySynthesisTablePresent', () => {
  it('requires the section for user-facing features', () => {
    expect(validateJourneySynthesisTablePresent('no table here').ok).toBe(false)
  })

  it('is a no-op for non_user_facing features', () => {
    expect(validateJourneySynthesisTablePresent('anything', { featureClassification: 'non_user_facing' }).ok).toBe(true)
  })
})

describe('validateJourneySynthesisTablePreservation', () => {
  it('fails when the table was removed entirely', () => {
    const before = '## Journey Synthesis Table\n| Login | A | B | C | ctx |'
    const result = validateJourneySynthesisTablePreservation(before, 'no table')
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('was removed')
  })

  it('passes when neither draft has the table', () => {
    expect(validateJourneySynthesisTablePreservation('none', 'none').ok).toBe(true)
  })
})

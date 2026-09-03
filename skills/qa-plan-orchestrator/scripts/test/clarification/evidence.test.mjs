import { describe, it, expect } from 'vitest'
import { classifyGroup } from '../../lib/clarification/evidence.mjs'
import { HASH, proposal } from './fixtures.mjs'

function groupFrom(proposalRow, extra = {}) {
  return {
    implicated_property: proposalRow.implicated_property,
    evidence_refs: proposalRow.evidence_refs,
    proposed_closing_values: proposalRow.proposed_closing_values,
    spine_row_status: proposalRow.spine_row_status,
    provisional_executable: proposalRow.provisional_executable,
    ...extra,
  }
}

describe('classifyGroup', () => {
  it('treats a unique observation reading as a requirement gap, never a close', () => {
    const row = proposal({
      evidence_refs: [{
        source_kind: 'observation',
        locator: 'context/widget-clock.md',
        quote: 'Clock label currently appears',
        sha256: HASH.observation,
        role: 'closing_candidate',
      }],
      proposed_closing_values: [{ closing_value: { relation: 'appear' }, evidence_index: 0 }],
    })
    const result = classifyGroup(groupFrom(row))
    expect(result.kind).toBe('requirement_gap')
    expect(result.closingValues).toHaveLength(0)
    expect(result.contradictionPairs).toEqual([])
    expect(result.evidenceRefs.map((ref) => ref.role)).toEqual(['contradiction_context'])
  })

  it('closes when a unique intended-requirement value is present and observation agrees or is absent', () => {
    const closed = classifyGroup(groupFrom(proposal()))
    expect(closed.kind).toBe('closed')
    const withAgreeingObservation = classifyGroup(groupFrom(proposal({
      evidence_refs: [
        proposal().evidence_refs[0],
        {
          source_kind: 'observation',
          locator: 'context/widget-clock.md',
          quote: 'Clock label currently appears',
          sha256: HASH.observation,
          role: 'contradiction_context',
        },
      ],
      proposed_closing_values: [
        { closing_value: { relation: 'appear' }, evidence_index: 0 },
        { closing_value: { relation: 'appear' }, evidence_index: 1 },
      ],
    })))
    expect(withAgreeingObservation.kind).toBe('closed')
  })

  it('marks contradictory_evidence when one closing value is incompatible with observation', () => {
    const result = classifyGroup(groupFrom(proposal({
      evidence_refs: [
        proposal().evidence_refs[0],
        {
          source_kind: 'observation',
          locator: 'context/widget-clock.md',
          quote: 'Clock label currently stays',
          sha256: HASH.observation,
          role: 'contradiction_context',
        },
      ],
      proposed_closing_values: [
        { closing_value: { relation: 'appear' }, evidence_index: 0 },
        { closing_value: { relation: 'stay' }, evidence_index: 1 },
      ],
    })))
    expect(result.kind).toBe('contradictory_evidence')
    expect(result.contradictionPairs).not.toHaveLength(0)
  })

  it('marks contradictory_evidence when two intended-requirement values are incompatible', () => {
    const result = classifyGroup(groupFrom(proposal({
      evidence_refs: [
        proposal().evidence_refs[0],
        {
          source_kind: 'confluence',
          locator: 'https://wiki.example/clock',
          quote: 'Clock label remains visible',
          sha256: HASH.confluence,
          role: 'closing_candidate',
        },
      ],
      proposed_closing_values: [
        { closing_value: { relation: 'appear' }, evidence_index: 0 },
        { closing_value: { relation: 'remain-visible' }, evidence_index: 1 },
      ],
    })))
    expect(result.kind).toBe('contradictory_evidence')
    expect(result.contradictionPairs.length).toBeGreaterThan(0)
  })

  it('treats a unique jira-cited non-enum relation slug as a requirement gap, never a close', () => {
    const result = classifyGroup(groupFrom(proposal({
      proposed_closing_values: [{ closing_value: { relation: 'still-shows' }, evidence_index: 0 }],
    })))
    expect(result.kind).toBe('requirement_gap')
    expect(result.closingValues).toHaveLength(0)
  })

  it('treats unconfirmed and provisional executable expected as non-closing gaps', () => {
    const unconfirmed = classifyGroup(groupFrom(proposal({ spine_row_status: 'unconfirmed' })))
    const provisional = classifyGroup(groupFrom(proposal({ provisional_executable: true })))
    expect(unconfirmed.kind).toBe('requirement_gap')
    expect(provisional.kind).toBe('requirement_gap')
  })
})

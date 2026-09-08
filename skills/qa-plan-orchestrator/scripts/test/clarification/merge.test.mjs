import { describe, it, expect } from 'vitest'
import { mergeByQuestionIdentity } from '../../lib/clarification/merge.mjs'
import { HASH, proposal } from './fixtures.mjs'

describe('mergeByQuestionIdentity', () => {
  it('unions evidence by source_kind, locator, and sha256 on the same question identity', () => {
    const first = proposal()
    const second = proposal({
      evidence_refs: [
        first.evidence_refs[0],
        {
          source_kind: 'confluence',
          locator: 'https://wiki.example/clock',
          quote: 'Clock label remains visible',
          sha256: HASH.confluence,
          role: 'closing_candidate',
        },
      ],
      proposed_closing_values: [
        { closing_value: { relation: 'remain-visible' }, evidence_index: 1 },
      ],
    })
    const groups = mergeByQuestionIdentity([first, second], 'WIDGET-1')
    expect(groups).toHaveLength(1)
    expect(groups[0].evidence_refs).toHaveLength(2)
    expect(groups[0].proposed_closing_values).toHaveLength(2)
  })

  it('keeps separate identities when implicated_property differs', () => {
    const groups = mergeByQuestionIdentity([
      proposal({ implicated_property: 'precondition', proposed_closing_values: [] }),
      proposal({ implicated_property: 'expected_transition' }),
    ], 'WIDGET-1')
    expect(groups).toHaveLength(2)
  })

  it('splits source-closed affected_property proposals by distinct closing names', () => {
    const clock = proposal({
      implicated_property: 'affected_property',
      trigger_ref_hashes: [],
      proposed_closing_values: [{
        closing_value: { name: 'clock_label', label: 'Clock label' },
        evidence_index: 0,
      }],
    })
    const overlay = proposal({
      implicated_property: 'affected_property',
      trigger_ref_hashes: [],
      affected_property: 'overlay_title',
      proposed_closing_values: [{
        closing_value: { name: 'overlay_title', label: 'Overlay title' },
        evidence_index: 0,
      }],
    })
    const groups = mergeByQuestionIdentity([clock, overlay], 'WIDGET-1')
    expect(groups).toHaveLength(2)
    const names = groups.map((group) => group.proposed_closing_values[0].closing_value.name).sort()
    expect(names).toEqual(['clock_label', 'overlay_title'])
  })

  it('unions affected_property proposals that share one closing name', () => {
    const first = proposal({
      implicated_property: 'affected_property',
      trigger_ref_hashes: [],
      proposed_closing_values: [{
        closing_value: { name: 'clock_label', label: 'Clock label' },
        evidence_index: 0,
      }],
    })
    const second = proposal({
      implicated_property: 'affected_property',
      trigger_ref_hashes: [],
      evidence_refs: [
        first.evidence_refs[0],
        {
          source_kind: 'confluence',
          locator: 'https://wiki.example/clock',
          quote: 'Clock label remains visible',
          sha256: HASH.confluence,
          role: 'closing_candidate',
        },
      ],
      proposed_closing_values: [{
        closing_value: { name: 'clock_label', label: 'Clock label' },
        evidence_index: 1,
      }],
    })
    const groups = mergeByQuestionIdentity([first, second], 'WIDGET-1')
    expect(groups).toHaveLength(1)
    expect(groups[0].proposed_closing_values).toHaveLength(2)
  })

  it('keeps one group when one affected_property proposal carries two names', () => {
    const groups = mergeByQuestionIdentity([
      proposal({
        implicated_property: 'affected_property',
        trigger_ref_hashes: [],
        proposed_closing_values: [
          { closing_value: { name: 'clock_label', label: 'Clock label' }, evidence_index: 0 },
          { closing_value: { name: 'overlay_title', label: 'Overlay title' }, evidence_index: 0 },
        ],
      }),
    ], 'WIDGET-1')
    expect(groups).toHaveLength(1)
    expect(groups[0].proposed_closing_values).toHaveLength(2)
  })

  it('keeps one group for an affected_property gap with empty proposed_closing_values', () => {
    const gap = {
      implicated_property: 'affected_property',
      trigger_ref_hashes: [],
      proposed_closing_values: [],
    }
    const groups = mergeByQuestionIdentity([proposal(gap), proposal(gap)], 'WIDGET-1')
    expect(groups).toHaveLength(1)
    expect(groups[0].proposed_closing_values).toHaveLength(0)
  })
})

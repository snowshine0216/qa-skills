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
})

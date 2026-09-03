import { describe, it, expect } from 'vitest'
import { keepProposals } from '../../lib/clarification/filter.mjs'
import { proposal } from './fixtures.mjs'

describe('keepProposals', () => {
  it('drops documentation, exploratory, and execution-feasibility kinds', () => {
    const kept = keepProposals([
      proposal({ kind: 'documentation_weakness' }),
      proposal({ kind: 'exploratory_unknown' }),
      proposal({ kind: 'execution_feasibility' }),
      proposal({ implicated_property: 'precondition', proposed_closing_values: [] }),
    ], {})
    expect(kept).toHaveLength(1)
    expect(kept[0].implicated_property).toBe('precondition')
  })

  it('drops extras without implication_citation and keeps cited extras', () => {
    const uncited = proposal({
      implicated_property: 'permissions',
      implication_citation: false,
      proposed_closing_values: [],
    })
    const cited = proposal({
      implicated_property: 'permissions',
      implication_citation: true,
      proposed_closing_values: [],
    })
    expect(keepProposals([uncited], {})).toHaveLength(0)
    expect(keepProposals([cited], {}).map((row) => row.implicated_property)).toEqual(['permissions'])
  })

  it('drops extras flagged cited when evidence_refs are empty', () => {
    const flaggedEmpty = proposal({
      implicated_property: 'permissions',
      implication_citation: true,
      evidence_refs: [],
      proposed_closing_values: [],
    })
    expect(keepProposals([flaggedEmpty], {})).toHaveLength(0)
  })

  it('implicates comparison from parity-port or a legacy reference even without a citation flag', () => {
    const comparison = proposal({
      implicated_property: 'comparison',
      implication_citation: false,
      proposed_closing_values: [],
    })
    expect(keepProposals([comparison], { featureType: 'parity-port' })).toHaveLength(1)
    expect(keepProposals([comparison], { legacyReference: 'legacy-clock' })).toHaveLength(1)
    expect(keepProposals([comparison], { featureType: 'enhancement' })).toHaveLength(0)
  })

  it('does not re-ask excluded spine-row dispositions', () => {
    const kept = keepProposals([
      proposal({ spine_row_status: 'out-of-scope' }),
      proposal({ spine_row_status: 'deferred' }),
      proposal({ spine_row_status: 'not-applicable' }),
      proposal({ spine_row_status: 'unconfirmed' }),
    ], {})
    expect(kept).toHaveLength(1)
    expect(kept[0].spine_row_status).toBe('unconfirmed')
  })
})

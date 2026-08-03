import { describe, expect, it } from 'vitest'
import fixture from './fixtures/comparison/approved-generalizable.json' with { type: 'json' }
import { promotePlanComparison } from '../lib/comparisonPromotion.mjs'

describe('promotePlanComparison', () => {
  it('stages only approved generalizable rows with gap-miner ownership and complete lineage', () => {
    const result = promotePlanComparison(fixture)
    expect(result.errors).toEqual([])
    expect(result.proposals).toHaveLength(1)
    expect(result.rejected).toEqual([expect.objectContaining({ scenario_id: 'REF-OBJECT-ID' })])
    expect(result.proposals[0]).toMatchObject({
      owner: 'qa-plan-gap-miner',
      status: 'staging',
      approval_required: true,
      available_at: fixture.available_at,
      source_artifacts: fixture.source_artifacts,
      article: { type: 'cross_functional', target_category: 'Regression / Known Risks' },
    })
    expect(result.proposals[0].proposal_id).toMatch(/^xf-proposal:sha256:/)
    expect(result.proposals[0].proposal_digest).toMatch(/^sha256:/)
  })

  it('is deterministic and rejects malformed top-level lineage', () => {
    expect(promotePlanComparison(fixture)).toEqual(promotePlanComparison(structuredClone(fixture)))
    const invalid = promotePlanComparison({ ...fixture, source_artifacts: [] })
    expect(invalid.proposals).toEqual([])
    expect(invalid.errors).toContain('source_artifacts must contain source and golden lineage')
  })
})

import { describe, expect, it } from 'vitest'

const expectedIds = [
  'analytics-privacy',
  'bounded-recovery',
  'legacy-route-configuration',
  'locale-accessibility-resilience',
  'personalization-state-contracts',
  'provider-consumer-atomicity',
  'release-governance',
  'rollout-rollback',
  'test-effectiveness',
]

const loadSubject = async () => import('../lib/coverageLenses.mjs').catch(() => ({ coverageLenses: () => [] }))

describe('coverageLenses', () => {
  it('catches removing any approved missing-point lens', async () => {
    const { coverageLenses } = await loadSubject()
    const lenses = coverageLenses()

    expect(lenses.map(({ id }) => id).sort()).toEqual(expectedIds)
  })

  it('catches duplicate ids or missing canonical-layer ownership', async () => {
    const { coverageLenses } = await loadSubject()
    const lenses = coverageLenses()
    const ids = lenses.map(({ id }) => id)

    expect(new Set(ids).size).toBe(ids.length)
    expect(lenses.every(({ title, canonical_layer, explanation }) =>
      [title, canonical_layer, explanation].every((value) => typeof value === 'string' && value.trim().length > 0))).toBe(true)
  })
})

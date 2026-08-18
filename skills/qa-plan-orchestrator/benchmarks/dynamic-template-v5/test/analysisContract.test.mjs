import { describe, expect, it } from 'vitest'

const families = ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']
const lensIds = [
  'analytics-privacy', 'bounded-recovery', 'legacy-route-configuration',
  'locale-accessibility-resilience', 'personalization-state-contracts',
  'provider-consumer-atomicity', 'release-governance', 'rollout-rollback',
  'test-effectiveness',
]

const validBrief = () => ({
  schema_version: '1.0.0',
  feature_id: 'BCIN-8194',
  source_families: families.map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
  risks: [{
    id: 'RISK-001', priority: 'P0', statement: 'Snapshot delivery may be suppressed accidentally.',
    source_refs: ['jira:AC2'], surfaces: ['Library'], lens_ids: ['bounded-recovery'],
  }],
  lens_dispositions: lensIds.map((lens_id) => ({
    lens_id, status: 'covered', reason: 'Direct evidence identifies a testable behavior.', source_refs: ['jira:AC2'],
  })),
})

const loadSubject = async () => import('../lib/analysisContract.mjs').catch(() => ({
  validateCoverageBrief: () => ({ ok: false, errors: ['module missing'], brief: null }),
  renderCoverageBrief: () => '',
}))

describe('validateCoverageBrief', () => {
  it('accepts one complete typed brief and renders its evidence decisions', async () => {
    const { validateCoverageBrief, renderCoverageBrief } = await loadSubject()
    const result = validateCoverageBrief(validBrief())

    expect(result).toEqual({ ok: true, errors: [], brief: validBrief() })
    expect(renderCoverageBrief(result.brief)).toContain('RISK-001')
    expect(renderCoverageBrief(result.brief)).toContain('bounded-recovery')
    expect(renderCoverageBrief(result.brief)).toContain('# BCIN-8194 Coverage Brief')
  })

  it('accepts a parameterized feature_id and still rejects a foreign id', async () => {
    const { validateCoverageBrief, renderCoverageBrief } = await loadSubject()
    const brief = { ...validBrief(), feature_id: 'BCVE-6124' }
    const accepted = validateCoverageBrief(brief, { expectedFeatureId: 'BCVE-6124' })
    const rejected = validateCoverageBrief(validBrief(), { expectedFeatureId: 'BCVE-6124' })

    expect(accepted).toEqual({ ok: true, errors: [], brief })
    expect(rejected.ok).toBe(false)
    expect(rejected.errors).toContain('feature_id must be BCVE-6124')
    expect(renderCoverageBrief(brief)).toContain('# BCVE-6124 Coverage Brief')
  })

  it('does not require xf or wiki when requiredFamilies is the live requested-only list', async () => {
    const { validateCoverageBrief } = await loadSubject()
    const brief = {
      ...validBrief(),
      source_families: ['jira', 'github'].map((id) => ({
        id, disposition: 'used', source_refs: [`${id}:artifact`],
      })),
    }
    const accepted = validateCoverageBrief(brief, { requiredFamilies: ['jira', 'github'] })
    const rejected = validateCoverageBrief(brief)

    expect(accepted.ok).toBe(true)
    expect(rejected.ok).toBe(false)
    expect(rejected.errors).toContain('missing source family: xf')
    expect(rejected.errors).toContain('missing source family: wiki')
  })

  it.each([
    ['a required source family is absent', (brief) => ({ ...brief, source_families: brief.source_families.slice(1) }), 'missing source family: jira'],
    ['a risk has no source reference', (brief) => ({ ...brief, risks: [{ ...brief.risks[0], source_refs: [] }] }), 'RISK-001 requires source_refs'],
    ['a lens is unknown', (brief) => ({ ...brief, lens_dispositions: [...brief.lens_dispositions, { lens_id: 'unknown', status: 'covered', reason: 'x', source_refs: ['jira:x'] }] }), 'unknown lens: unknown'],
    ['an approved lens has no disposition', (brief) => ({ ...brief, lens_dispositions: brief.lens_dispositions.slice(1) }), 'missing lens disposition: analytics-privacy'],
    ['a not-applicable lens has no reason', (brief) => ({ ...brief, lens_dispositions: brief.lens_dispositions.map((row, index) => index === 0 ? { ...row, status: 'not_applicable', reason: '' } : row) }), 'analytics-privacy not_applicable requires reason'],
    ['a not-applicable lens has no source reference', (brief) => ({ ...brief, lens_dispositions: brief.lens_dispositions.map((row, index) => index === 0 ? { ...row, status: 'not_applicable', source_refs: [] } : row) }), 'analytics-privacy not_applicable requires source_refs'],
  ])('rejects when %s', async (_name, mutate, expected) => {
    const { validateCoverageBrief } = await loadSubject()
    const result = validateCoverageBrief(mutate(validBrief()))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain(expected)
  })
})

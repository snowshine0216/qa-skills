import { describe, expect, it } from 'vitest'
import { joinDefectFamilies, partitionFamilies } from '../../lib/analytics/families.mjs'
import {
  finding,
  freezeFindings,
  GOLDEN_CUTOFF_AT,
  goldenFamilies,
  postReleaseInternalFirst,
} from './fixtures/families.mjs'

const byFamilyId = (families) => Object.fromEntries(families.map((row) => [row.familyId, row]))

const overlapFamily = (families) =>
  families.find((row) => row.channels.test && row.channels.customer && row.confirmation === 'confirmed')

describe('joinDefectFamilies QNT-02', () => {
  it('QNT-02 two supported aliases merge to one family and T counts once', () => {
    const findings = freezeFindings([
      finding({ id: 'TEST-1', channel: 'test', aliases: ['QA-1'], aliasEvidence: 'supported' }),
      finding({ id: 'QA-1', channel: 'test', aliases: ['TEST-1'], aliasEvidence: 'supported' }),
    ])
    const families = joinDefectFamilies(findings)
    expect(families).toHaveLength(1)
    expect(families[0].aliases).toEqual(['QA-1', 'TEST-1'])
    expect(families[0].confirmation).toBe('confirmed')
    const parts = partitionFamilies(families, { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.T).toHaveLength(1)
    expect(parts.C).toHaveLength(0)
    expect(findings).toHaveLength(2)
  })

  it('QNT-02 unresolved alias pair stays two families excluded from T/C/O', () => {
    const findings = freezeFindings([
      finding({ id: 'U-TEST', channel: 'test', aliases: ['U-CUST'], aliasEvidence: 'unresolved' }),
      finding({ id: 'U-CUST', channel: 'customer', aliases: ['U-TEST'], aliasEvidence: 'unresolved' }),
    ])
    const families = joinDefectFamilies(findings)
    expect(families).toHaveLength(2)
    expect(families.every((row) => row.confirmation === 'unresolved')).toBe(true)
    const parts = partitionFamilies(families, { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.T).toEqual([])
    expect(parts.C).toEqual([])
    expect(parts.O).toEqual([])
    expect(parts.unresolved).toHaveLength(2)
    expect(findings).toHaveLength(2)
  })

  it('QNT-02 overlap family retains test and customer channel history', () => {
    const findings = freezeFindings([
      finding({
        id: 'OT-01',
        channel: 'test',
        aliases: ['OC-01'],
        aliasEvidence: 'supported',
        firstDetectedAt: '2026-01-10T00:00:00.000Z',
      }),
      finding({
        id: 'OC-01',
        channel: 'customer',
        aliases: ['OT-01'],
        aliasEvidence: 'supported',
        firstDetectedAt: '2026-02-20T00:00:00.000Z',
      }),
    ])
    const families = joinDefectFamilies(findings)
    expect(families).toHaveLength(1)
    const family = overlapFamily(families)
    expect(family.channels.test.keys).toEqual(['OT-01'])
    expect(family.channels.test.firstDetectedAt).toBe('2026-01-10T00:00:00.000Z')
    expect(family.channels.test.beforeRelease).toBe(true)
    expect(family.channels.customer.keys).toEqual(['OC-01'])
    expect(family.channels.customer.firstDetectedAt).toBe('2026-02-20T00:00:00.000Z')
    const parts = partitionFamilies(families, { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.T).toEqual([family.familyId])
    expect(parts.C).toEqual([family.familyId])
    expect(parts.O).toEqual([family.familyId])
  })

  it('QNT-02 post-release internal-first family stays in C not T so it cannot disappear from C', () => {
    const core = freezeFindings(goldenFamilies())
    const extra = freezeFindings(postReleaseInternalFirst())
    const coreParts = partitionFamilies(joinDefectFamilies(core), { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(coreParts.C).toHaveLength(5)
    expect(coreParts.T).toHaveLength(20)
    const combined = freezeFindings([...goldenFamilies(), ...postReleaseInternalFirst()])
    const families = joinDefectFamilies(combined)
    const parts = partitionFamilies(families, { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.C).toHaveLength(6)
    expect(parts.T).toHaveLength(20)
    expect(parts.O).toHaveLength(2)
    const postFamily = families.find((row) => (row.aliases ?? []).includes('PT-01'))
    expect(postFamily).toBeTruthy()
    expect(postFamily.channels.customer).not.toBeNull()
    expect(postFamily.channels.test.beforeRelease).toBe(false)
    expect(parts.C).toContain(postFamily.familyId)
    expect(parts.T).not.toContain(postFamily.familyId)
    expect(parts.O).not.toContain(postFamily.familyId)
    expect(parts.customerOnly).toContain(postFamily.familyId)
    expect(byFamilyId(families)[postFamily.familyId].channels.customer.keys).toContain('PC-01')
    expect(extra).toHaveLength(2)
  })
})

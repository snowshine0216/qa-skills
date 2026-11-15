import { describe, expect, it } from 'vitest'
import { buildOwnership, linkedDefectKeys, isDefectType, NO_OWNERSHIP } from '../../../lib/readers/jira/ownership.mjs'
import { fixture } from './scenario.mjs'

describe('buildOwnership (cf[QA Owner] = currentUser())', () => {
  const ownership = buildOwnership(fixture('search-owned-p0').issues)

  it('owned features are the non-defect owned issues; every owned key is kept', () => {
    expect(ownership.available).toBe(true)
    expect([...ownership.features].sort()).toEqual(['BCIN-10482', 'BCIN-152', 'BCIN-9416'])
    expect([...ownership.ownedKeys].sort()).toEqual(['BCIN-10482', 'BCIN-152', 'BCIN-9416'])
  })

  it('an owned defect is owned but is not a feature', () => {
    const own = buildOwnership([{ key: 'BCIN-7', fields: { issuetype: { name: 'Defect' }, issuelinks: [] } }])
    expect([...own.ownedKeys]).toEqual(['BCIN-7'])
    expect([...own.features]).toEqual([])
  })

  it('linked defect keys come from the features’ links (defect types only)', () => {
    expect(linkedDefectKeys(ownership)).toEqual(['BCFR-6572', 'BCFR-6617', 'BCGM-10285', 'BCIN-10504', 'BCIN-10631', 'BCIN-10665', 'BCSA-6023'])
  })

  it('NO_OWNERSHIP is unavailable and empty', () => {
    expect(NO_OWNERSHIP.available).toBe(false)
    expect(linkedDefectKeys(NO_OWNERSHIP)).toEqual([])
  })

  it('defect types', () => {
    expect(isDefectType('Defect')).toBe(true)
    expect(isDefectType('Bug')).toBe(true)
    expect(isDefectType('Feature')).toBe(false)
  })
})

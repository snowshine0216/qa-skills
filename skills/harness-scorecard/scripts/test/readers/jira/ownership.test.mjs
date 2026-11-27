import { describe, expect, it } from 'vitest'
import { buildOwnership, featureOwnerOf, linkedDefectKeys, isDefectType, NO_OWNERSHIP, qaOwnerOf } from '../../../lib/readers/jira/ownership.mjs'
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

// SPEC defect-verify-auto-mode B2: each owned issue keeps its QA owner (account id + display name only).
describe('QA owner per owned issue', () => {
  const QA = 'customfield_10520'
  const owner = { accountId: 'acc-1', displayName: ' Ada Lovelace ', emailAddress: 'ada@example.com', avatarUrls: {} }
  const issue = (key, type, qa, links = []) => ({ key, fields: { issuetype: { name: type }, issuelinks: links, [QA]: qa } })

  it('qaOwnerOf keeps the account id and trimmed display name, nothing else', () => {
    expect(qaOwnerOf({ [QA]: owner }, QA)).toEqual({ accountId: 'acc-1', displayName: 'Ada Lovelace' })
    expect(qaOwnerOf({ [QA]: null }, QA)).toBe(null)
    expect(qaOwnerOf({ [QA]: { displayName: 'x' } }, QA)).toBe(null)
    expect(qaOwnerOf({ [QA]: owner }, null)).toBe(null)
  })

  it('buildOwnership keeps each owned feature owner; featureOwnerOf picks the first owned feature with one', () => {
    const own = buildOwnership([issue('BCIN-2', 'Feature', null), issue('BCIN-1', 'Feature', owner)], QA)
    expect(own.owners.get('BCIN-1')).toEqual({ accountId: 'acc-1', displayName: 'Ada Lovelace' })
    expect(own.owners.has('BCIN-2')).toBe(false)
    expect(featureOwnerOf(['BCIN-2', 'BCIN-1'], own)).toEqual({ accountId: 'acc-1', displayName: 'Ada Lovelace' })
    expect(featureOwnerOf(['BCIN-2'], own)).toBe(null)
    expect(featureOwnerOf(['BCIN-1'], NO_OWNERSHIP)).toBe(null)
    expect(JSON.stringify([...own.owners])).not.toContain('example.com')
  })
})

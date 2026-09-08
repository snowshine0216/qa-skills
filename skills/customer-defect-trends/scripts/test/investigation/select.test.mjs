import { describe, expect, it } from 'vitest'
import {
  MAX_NEW_FAMILIES,
  selectInvestigationBatch,
} from '../../lib/investigation/select.mjs'
import {
  complaint,
  eightRankedFamilies,
  family,
  freezeFamilies,
} from './fixtures/batch.mjs'

const AUDIT_CLAIM = /audit sample|population prevalence/i

const snapshot = (value) => JSON.stringify(value)

describe('selectInvestigationBatch', () => {
  it('caps distinct familyIds at MAX_NEW_FAMILIES even when eight families are ranked', () => {
    expect(MAX_NEW_FAMILIES).toBe(5)
    const families = eightRankedFamilies()
    const policy = Object.freeze({ maxFamilies: 10 })
    const before = snapshot(families)
    const result = selectInvestigationBatch({ families, policy })
    expect(result.familyIds).toHaveLength(5)
    expect(result.familyIds).toHaveLength(MAX_NEW_FAMILIES)
    expect(result.familyIds.length).toBeLessThan(6)
    expect(new Set(result.familyIds).size).toBe(5)
    expect(result.selected).toHaveLength(5)
    expect(result.rejected).toHaveLength(3)
    expect(JSON.stringify(families)).toBe(before)
  })

  it('includes challenging and evidence-poor families when eligible, dropping a convenient confirmation first', () => {
    const families = eightRankedFamilies()
    const before = snapshot(families)
    const result = selectInvestigationBatch({ families })
    expect(result.familyIds).toEqual([
      'fam-1',
      'fam-2',
      'fam-3',
      'fam-challenge',
      'fam-poor',
    ])
    expect(result.familyIds).toContain('fam-challenge')
    expect(result.familyIds).toContain('fam-poor')
    expect(result.familyIds).not.toContain('fam-4')
    expect(result.familyIds).not.toContain('fam-5')
    expect(result.familyIds).not.toContain('fam-6')
    expect(result.rejected.map((row) => row.familyId).sort()).toEqual([
      'fam-4',
      'fam-5',
      'fam-6',
    ])
    expect(result.rejected.every((row) => typeof row.reason === 'string' && row.reason.length > 0)).toBe(true)
    expect(JSON.stringify(families)).toBe(before)
  })

  it('keeps every materially distinct complaint scope inside a selected family', () => {
    const families = freezeFamilies([
      family({
        familyId: 'fam-multi',
        impact: 90,
        recurrence: 9,
        contradiction: 9,
        actionability: 9,
        complaints: [
          complaint({ scopeId: 'scope-a', complaintId: 'C-A' }),
          complaint({ scopeId: 'scope-b', complaintId: 'C-B' }),
        ],
      }),
      family({ familyId: 'fam-other', impact: 10 }),
    ])
    const before = snapshot(families)
    const result = selectInvestigationBatch({ families })
    const selected = result.selected.find((row) => row.familyId === 'fam-multi')
    expect(result.familyIds).toContain('fam-multi')
    expect(selected.complaints.map((row) => row.scopeId)).toEqual(['scope-a', 'scope-b'])
    expect(selected.complaints).toHaveLength(2)
    expect(JSON.stringify(families)).toBe(before)
  })

  it('ranks by impact, recurrence, contradiction, actionability then stable familyId', () => {
    const families = freezeFamilies([
      family({
        familyId: 'fam-b',
        impact: 5,
        recurrence: 5,
        contradiction: 5,
        actionability: 5,
      }),
      family({
        familyId: 'fam-a',
        impact: 5,
        recurrence: 5,
        contradiction: 5,
        actionability: 5,
      }),
      family({
        familyId: 'fam-c',
        impact: 5,
        recurrence: 4,
        contradiction: 9,
        actionability: 9,
      }),
    ])
    const result = selectInvestigationBatch({ families })
    expect(result.familyIds).toEqual(['fam-a', 'fam-b', 'fam-c'])
  })

  it('never claims the purposive batch is an audit sample or population prevalence', () => {
    const families = eightRankedFamilies()
    const result = selectInvestigationBatch({ families })
    expect(result.denominator).toBe('purposive-investigation')
    expect(result.denominator).not.toMatch(/audit/i)
    expect(JSON.stringify(result)).not.toMatch(AUDIT_CLAIM)
  })

  it('does not mutate families or policy', () => {
    const families = eightRankedFamilies()
    const policy = Object.freeze({ maxFamilies: 5 })
    const beforeFamilies = snapshot(families)
    const beforePolicy = snapshot(policy)
    const result = selectInvestigationBatch({ families, policy })
    result.familyIds.push('invented')
    result.selected.pop()
    result.rejected.push({ familyId: 'invented', reason: 'invented' })
    expect(JSON.stringify(families)).toBe(beforeFamilies)
    expect(JSON.stringify(policy)).toBe(beforePolicy)
    expect(families).toHaveLength(8)
  })
})

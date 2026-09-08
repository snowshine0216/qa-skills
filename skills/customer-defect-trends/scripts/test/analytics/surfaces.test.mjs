import { describe, expect, it } from 'vitest'
import { reconcileSurfaceMemberships } from '../../lib/analytics/surfaces.mjs'

const freezeRows = (rows, idKey) => Object.freeze(rows.map((row) => Object.freeze({
  ...row,
  [idKey]: row[idKey],
  surfaces: Object.freeze([...(row.surfaces ?? [])]),
})))

describe('reconcileSurfaceMemberships QNT-04', () => {
  it('QNT-04 family on Library-Report and Library-Dashboard increments each surface by 1 and global by 1', () => {
    const families = freezeRows([
      {
        familyId: 'fam-overlap',
        surfaces: ['Library-Report', 'Library-Dashboard'],
      },
    ], 'familyId')
    const changes = freezeRows([
      {
        changeId: 'chg-overlap',
        surfaces: ['Library-Report', 'Library-Dashboard'],
      },
    ], 'changeId')
    const result = reconcileSurfaceMemberships({ families, changes })
    expect(result.bySurface['Library-Report'].familyCount).toBe(1)
    expect(result.bySurface['Library-Dashboard'].familyCount).toBe(1)
    expect(result.bySurface['Library-Report'].changeCount).toBe(1)
    expect(result.bySurface['Library-Dashboard'].changeCount).toBe(1)
    expect(result.global.familyCount).toBe(1)
    expect(result.global.changeCount).toBe(1)
    const surfaceFamilySum = Object.values(result.bySurface)
      .reduce((sum, row) => sum + row.familyCount, 0)
    expect(surfaceFamilySum).toBe(2)
    expect(surfaceFamilySum).not.toBe(result.global.familyCount)
    expect(result.global.familyIds).toEqual(['fam-overlap'])
    expect(families[0].surfaces).toEqual(['Library-Report', 'Library-Dashboard'])
    expect(changes[0].surfaces).toEqual(['Library-Report', 'Library-Dashboard'])
  })

  it('unmapped when surfaces empty', () => {
    const families = freezeRows([
      { familyId: 'fam-empty', surfaces: [] },
      { familyId: 'fam-missing' },
    ], 'familyId')
    const changes = freezeRows([
      { changeId: 'chg-empty', surfaces: [] },
    ], 'changeId')
    const result = reconcileSurfaceMemberships({ families, changes })
    expect(result.unmapped.familyIds).toEqual(['fam-empty', 'fam-missing'])
    expect(result.unmapped.changeIds).toEqual(['chg-empty'])
    expect(result.global.familyCount).toBe(2)
    expect(result.global.changeCount).toBe(1)
    expect(result.bySurface).toEqual({})
    expect(families[0].surfaces).toEqual([])
  })

  it('freezes inputs and does not mutate nested surface arrays', () => {
    const families = freezeRows([
      { familyId: 'fam-a', surfaces: ['Library-Report'] },
    ], 'familyId')
    const changes = freezeRows([
      { changeId: 'chg-a', surfaces: ['Library-Dashboard'] },
    ], 'changeId')
    const result = reconcileSurfaceMemberships({ families, changes })
    result.global.familyIds.push('fam-extra')
    result.bySurface['Library-Report'].familyIds.push('fam-extra')
    expect(families[0].familyId).toBe('fam-a')
    expect(families[0].surfaces).toEqual(['Library-Report'])
    expect(changes[0].surfaces).toEqual(['Library-Dashboard'])
  })
})

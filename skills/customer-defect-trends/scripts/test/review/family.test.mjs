import { describe, expect, it } from 'vitest'
import { familyKey, partitionCohorts } from '../../lib/review/family.mjs'

const proposal = (key, familyId) => Object.freeze({ key, familyId })

describe('familyKey', () => {
  it('uses familyId when it is a string and otherwise the proposal key', () => {
    expect(familyKey({ familyId: 'fam-a', key: 'BCIN-1' })).toBe('fam-a')
    expect(familyKey({ key: 'BCIN-1' })).toBe('BCIN-1')
    expect(familyKey({ familyId: 12, key: 'BCIN-2' })).toBe('BCIN-2')
  })
})

describe('partitionCohorts', () => {
  it('QNT-10 Family-separated development/calibration/audit prevent leakage; purposive CDA cases cannot estimate population accuracy', () => {
    const proposals = [
      proposal('BCIN-A1', 'align-1'),
      proposal('BCIN-C1', 'cal-1'),
      proposal('BCIN-U1', 'aud-1'),
      proposal('BCIN-D1', 'cda-1'),
    ]
    const partitioned = partitionCohorts({
      proposals,
      alignmentFamilies: ['align-1'],
      calibrationFamilies: ['cal-1'],
      auditFamilies: ['aud-1'],
      cdaBatchFamilies: ['cda-1'],
    })
    expect(partitioned.alignment.map((row) => row.key)).toEqual(['BCIN-A1'])
    expect(partitioned.calibration.map((row) => row.key)).toEqual(['BCIN-C1'])
    expect(partitioned.audit.map((row) => row.key)).toEqual(['BCIN-U1'])
    expect(partitioned.cdaBatch.map((row) => row.key)).toEqual(['BCIN-D1'])

    expect(() => partitionCohorts({
      proposals,
      alignmentFamilies: ['align-1', 'cal-1'],
      calibrationFamilies: ['cal-1'],
      auditFamilies: ['aud-1'],
    })).toThrow(/leak/i)

    expect(() => partitionCohorts({
      proposals,
      alignmentFamilies: ['align-1'],
      calibrationFamilies: ['cal-1'],
      auditFamilies: ['cda-1'],
      cdaBatchFamilies: ['cda-1'],
    })).toThrow(/cda/i)
  })

  it('does not mutate the incoming proposal list', () => {
    const proposals = Object.freeze([proposal('BCIN-A1', 'align-1')])
    const result = partitionCohorts({
      proposals,
      alignmentFamilies: ['align-1'],
      calibrationFamilies: [],
      auditFamilies: [],
    })
    expect(result.alignment).toHaveLength(1)
    expect(proposals).toHaveLength(1)
  })
})

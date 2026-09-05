import { describe, expect, it } from 'vitest'
import { projectStrip } from '../../lib/projection/strip.mjs'
import { trendsRecord } from './fixtures/record.mjs'

describe('projectStrip', () => {
  it('reports population, stillOpen, and 100% unlabeled when every overlay is empty', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
      trendsRecord({ key: 'BCFR-T003' }),
      trendsRecord({ key: 'BCFR-T004', statusCategory: 'new', firstToDoneAt: null }),
    ]
    expect(projectStrip(records)).toEqual({
      population: 4,
      stillOpen: 1,
      unlabeled: {
        deliverySurface: { labeled: 0, unlabeled: 4, unlabeledRate: 1 },
        capability: { labeled: 0, unlabeled: 4, unlabeledRate: 1 },
        rcaClass: { labeled: 0, unlabeled: 4, unlabeledRate: 1 },
      },
    })
  })

  it('computes per-tier unlabeled rates independently', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: ['Library-Report'] }),
      trendsRecord({
        key: 'BCFR-T002',
        deliverySurface: ['Library-Dashboard'],
        rcaClass: 'missed-test',
      }),
      trendsRecord({ key: 'BCFR-T003' }),
      trendsRecord({ key: 'BCFR-T004' }),
    ]
    expect(projectStrip(records)).toEqual({
      population: 4,
      stillOpen: 0,
      unlabeled: {
        deliverySurface: { labeled: 2, unlabeled: 2, unlabeledRate: 0.5 },
        capability: { labeled: 0, unlabeled: 4, unlabeledRate: 1 },
        rcaClass: { labeled: 1, unlabeled: 3, unlabeledRate: 0.75 },
      },
    })
  })

  it('does not mutate records', () => {
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: Object.freeze(['Library-Report']),
    }))
    const records = Object.freeze([record])
    expect(projectStrip(records).population).toBe(1)
    expect(record.deliverySurface).toEqual(['Library-Report'])
    expect(records[0]).toBe(record)
  })
})

import { describe, expect, it } from 'vitest'
import { membership } from '../../lib/projection/membership.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const ROW_KEYS = [
  'key',
  'defectRelease',
  'escalated',
  'regression',
  'rcaClass',
  'deliverySurface',
  'capability',
  'statusCategory',
]

const planted = () => [
  trendsRecord({
    key: 'BCFR-M003',
    defectRelease: 'Never',
    regression: true,
    escalated: false,
  }),
  trendsRecord({
    key: 'BCFR-M001',
    defectRelease: 'Never',
    statusCategory: 'done',
    deliverySurface: ['Library-Report', 'Library-Dashboard'],
    rcaClass: 'missed-test',
    issueCategory: 'Functionality',
  }),
  trendsRecord({
    key: 'BCFR-M002',
    defectRelease: 'Never',
    statusCategory: 'new',
    firstToDoneAt: null,
  }),
  trendsRecord({
    key: 'BCFR-M004',
    defectRelease: 'Never',
    regression: true,
    escalated: true,
  }),
  trendsRecord({
    key: 'BCFR-M005',
    defectRelease: 'Unscheduled',
  }),
  trendsRecord({
    key: 'BCFR-M006',
    defectRelease: '',
  }),
  trendsRecord({
    key: 'BCFR-M007',
    defectRelease: '26.07',
    rcaClass: 'spec-gap',
    capability: ['Export'],
  }),
]

const keysOf = (result) => result.rows.map((row) => row.key)

describe('membership', () => {
  it('forbids strip as a roster', () => {
    expect(membership(planted(), { kind: 'strip' })).toEqual({
      forbidden: 'strip',
      rows: [],
    })
  })

  it('lists only currently Done keys for a leadTime click', () => {
    const result = membership(planted(), { kind: 'leadTime', defectRelease: 'Never' })
    expect(keysOf(result)).toEqual(['BCFR-M001', 'BCFR-M003', 'BCFR-M004'])
  })

  it('lists only Regression Yes for a regression bar click', () => {
    const result = membership(planted(), { kind: 'regression', defectRelease: 'Never' })
    expect(keysOf(result)).toEqual(['BCFR-M003', 'BCFR-M004'])
  })

  it('intersects regression with Escalated Yes when that grouped bar is clicked', () => {
    const result = membership(planted(), {
      kind: 'regression',
      defectRelease: 'Never',
      split: { kind: 'escalated', side: true },
    })
    expect(keysOf(result)).toEqual(['BCFR-M004'])
  })

  it('includes a multi-label ticket on every rank slug it carries', () => {
    const report = membership(planted(), {
      kind: 'rank',
      overlay: 'deliverySurface',
      slug: 'Library-Report',
    })
    const dashboard = membership(planted(), {
      kind: 'rank',
      overlay: 'deliverySurface',
      slug: 'Library-Dashboard',
    })
    expect(keysOf(report)).toEqual(['BCFR-M001'])
    expect(keysOf(dashboard)).toEqual(['BCFR-M001'])
  })

  it('lists only that RCA class', () => {
    const result = membership(planted(), { kind: 'rca', rcaClass: 'missed-test' })
    expect(keysOf(result)).toEqual(['BCFR-M001'])
    expect(membership(planted(), { kind: 'rca', rcaClass: 'spec-gap' }).rows).toHaveLength(1)
  })

  it('treats empty Release and Unscheduled as different volume key sets', () => {
    const empty = membership(planted(), { kind: 'volume', defectRelease: '' })
    const unscheduled = membership(planted(), { kind: 'volume', defectRelease: 'Unscheduled' })
    expect(keysOf(empty)).toEqual(['BCFR-M006'])
    expect(keysOf(unscheduled)).toEqual(['BCFR-M005'])
  })

  it('does not mutate frozen input and omits gist, issueCategory, and summary', () => {
    const records = planted().map((record) => Object.freeze({
      ...record,
      deliverySurface: Object.freeze([...record.deliverySurface]),
      capability: Object.freeze([...record.capability]),
    }))
    Object.freeze(records)
    const snapshot = records.map((record) => record.key)
    const result = membership(records, { kind: 'leadTime', defectRelease: 'Never' })
    expect(records.map((record) => record.key)).toEqual(snapshot)
    expect(Object.keys(result.rows[0])).toEqual(ROW_KEYS)
    expect(result.rows[0]).not.toHaveProperty('rcaGist')
    expect(result.rows[0]).not.toHaveProperty('issueCategory')
    expect(result.rows[0]).not.toHaveProperty('summary')
    expect(result.rows[0].deliverySurface).toEqual(['Library-Report', 'Library-Dashboard'])
    expect(result.rows[0].deliverySurface).not.toBe(records[1].deliverySurface)
  })
})

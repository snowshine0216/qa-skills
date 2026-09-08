import { describe, expect, it } from 'vitest'
import { membership } from '../../lib/projection/membership.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const ROW_KEYS = [
  'key',
  'defectRelease',
  'reportBuild',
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

  it('lists every record of that RCA class when side is all', () => {
    const records = [
      ...planted(),
      trendsRecord({
        key: 'BCFR-M008',
        defectRelease: '26.07',
        rcaClass: 'missed-test',
        escalated: true,
        regression: true,
      }),
    ]
    const result = membership(records, {
      kind: 'rca',
      rcaClass: 'missed-test',
      split: 'escalated',
      side: 'all',
    })
    expect(keysOf(result)).toEqual(['BCFR-M001', 'BCFR-M008'])
  })

  it('filters RCA yes/no against the current split field', () => {
    const records = [
      ...planted(),
      trendsRecord({
        key: 'BCFR-M008',
        defectRelease: '26.07',
        rcaClass: 'missed-test',
        escalated: true,
        regression: false,
      }),
    ]
    const yes = membership(records, {
      kind: 'rca',
      rcaClass: 'missed-test',
      split: 'escalated',
      side: 'yes',
    })
    const no = membership(records, {
      kind: 'rca',
      rcaClass: 'missed-test',
      split: 'escalated',
      side: 'no',
    })
    expect(keysOf(yes)).toEqual(['BCFR-M008'])
    expect(keysOf(no)).toEqual(['BCFR-M001'])
  })

  it('lists keys whose parsed Build Number matches a generated click', () => {
    const records = [
      ...planted(),
      trendsRecord({
        key: 'BCFR-M008',
        defectRelease: 'Never',
        reportBuild: 'MicroStrategy ONE June 2025',
      }),
      trendsRecord({
        key: 'BCFR-M009',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE June 2025',
      }),
      trendsRecord({
        key: 'BCFR-M010',
        defectRelease: '26.07',
        reportBuild: '11.4.1200.01506',
      }),
    ]
    const result = membership(records, { kind: 'generated', defectRelease: '25.06' })
    expect(keysOf(result)).toEqual(['BCFR-M008', 'BCFR-M009'])
    expect(result.rows[0].reportBuild).toBe('MicroStrategy ONE June 2025')
    expect(result.rows.every((row) => row.defectRelease !== '25.06')).toBe(true)
  })

  it('lists every generated key without a split and only Escalated-yes when that side is set', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-G001',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
        escalated: true,
      }),
      trendsRecord({
        key: 'BCFR-G002',
        defectRelease: 'Never',
        reportBuild: 'MicroStrategy ONE October 2025',
        escalated: false,
      }),
    ]
    const all = membership(records, { kind: 'generated', defectRelease: '25.10' })
    const escalated = membership(records, {
      kind: 'generated',
      defectRelease: '25.10',
      split: { kind: 'escalated', side: true },
    })
    expect(keysOf(all)).toEqual(['BCFR-G001', 'BCFR-G002'])
    expect(keysOf(escalated)).toEqual(['BCFR-G001'])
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

  it('includes per-field decision.state when the record carries a decision', () => {
    const records = [
      {
        ...trendsRecord({
          key: 'BCFR-M001',
          defectRelease: 'Never',
          rcaClass: 'missed-test',
        }),
        decision: {
          deliverySurface: { state: 'proposed' },
          capability: { state: 'human_accepted' },
          rca: { state: 'conflicted' },
        },
      },
    ]
    const result = membership(records, { kind: 'rca', rcaClass: 'missed-test' })
    expect(result.rows[0].decision).toEqual({
      deliverySurface: 'proposed',
      capability: 'human_accepted',
      rca: 'conflicted',
    })
    expect(result.rows[0]).not.toHaveProperty('rcaGist')
  })
})

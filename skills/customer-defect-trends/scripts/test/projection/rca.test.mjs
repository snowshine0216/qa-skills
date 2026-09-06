import { describe, expect, it } from 'vitest'
import { projectRca } from '../../lib/projection/rca.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const zeroSplits = {
  escalated: { yes: 0, no: 0 },
  regression: { yes: 0, no: 0 },
  done: { yes: 0, no: 0 },
}

describe('projectRca', () => {
  it('always returns seven closed members and never an Unknown row', () => {
    const result = projectRca([trendsRecord({ key: 'BCFR-T001' })])
    expect(result.rows).toHaveLength(7)
    expect(result.rows.every((row) => row.rcaClass !== 'Unknown' && row.rcaClass !== null)).toBe(true)
    expect(result.rows.map((row) => row.rcaClass)).toEqual([
      'missed-test',
      'no-test',
      'spec-gap',
      'environment-bound',
      'unsupported',
      'upgrade-path',
      'process-gap',
    ])
  })

  it('keeps all seven members at count 0 when every ticket is unlabeled', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    expect(projectRca(records)).toEqual({
      labeled: 0,
      unlabeled: 2,
      unlabeledRate: 1,
      rows: [
        { rcaClass: 'missed-test', count: 0, splits: zeroSplits },
        { rcaClass: 'no-test', count: 0, splits: zeroSplits },
        { rcaClass: 'spec-gap', count: 0, splits: zeroSplits },
        { rcaClass: 'environment-bound', count: 0, splits: zeroSplits },
        { rcaClass: 'unsupported', count: 0, splits: zeroSplits },
        { rcaClass: 'upgrade-path', count: 0, splits: zeroSplits },
        { rcaClass: 'process-gap', count: 0, splits: zeroSplits },
      ],
    })
  })

  it('sorts labeled classes by count desc then RCA_CLASSES order', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', rcaClass: 'process-gap' }),
      trendsRecord({ key: 'BCFR-T002', rcaClass: 'missed-test' }),
      trendsRecord({ key: 'BCFR-T003', rcaClass: 'missed-test' }),
      trendsRecord({ key: 'BCFR-T004' }),
    ]
    const result = projectRca(records)
    expect(result.labeled).toBe(3)
    expect(result.unlabeled).toBe(1)
    expect(result.unlabeledRate).toBe(0.25)
    expect(result.rows.map((row) => row.rcaClass)).toEqual([
      'missed-test',
      'process-gap',
      'no-test',
      'spec-gap',
      'environment-bound',
      'unsupported',
      'upgrade-path',
    ])
    expect(result.rows[0].count).toBe(2)
    expect(result.rows[1].count).toBe(1)
    expect(result.rows.slice(2).map((row) => row.count)).toEqual([0, 0, 0, 0, 0])
  })

  it('counts independent splits on each RCA row', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        rcaClass: 'missed-test',
        escalated: true,
        regression: false,
      }),
      trendsRecord({
        key: 'BCFR-T002',
        rcaClass: 'missed-test',
        escalated: false,
        regression: true,
      }),
    ]
    const result = projectRca(records)
    expect(result.rows[0]).toEqual({
      rcaClass: 'missed-test',
      count: 2,
      splits: {
        escalated: { yes: 1, no: 1 },
        regression: { yes: 1, no: 1 },
        done: { yes: 2, no: 0 },
      },
    })
    expect(result.rows[1].splits).toEqual(zeroSplits)
  })
})

import { describe, expect, it } from 'vitest'
import {
  SAME_MONTH_CALENDAR_POLICY,
  SHIFTED_CALENDAR_POLICY,
} from '../../lib/series/calendarPolicy.mjs'
import {
  assignmentBuckets,
  diffCalendarPolicies,
  rebuildGeneratedSeries,
  reconcileRebuild,
} from '../../lib/series/calendarMigration.mjs'
import { isTrackedCalendarRelease } from '../../lib/series/defectRelease.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const planted = () => [
  trendsRecord({
    key: 'BCFR-M001',
    defectRelease: '25.07',
    reportBuild: 'MicroStrategy ONE June 2025',
  }),
  trendsRecord({
    key: 'BCFR-M002',
    defectRelease: '26.07',
    reportBuild: 'MicroStrategy ONE June 2025',
  }),
  trendsRecord({
    key: 'BCFR-M003',
    defectRelease: '26.07',
    reportBuild: 'MicroStrategy ONE October 2025',
  }),
  trendsRecord({
    key: 'BCFR-M004',
    defectRelease: '25.07',
    reportBuild: '11.4.1200.01506',
  }),
  trendsRecord({
    key: 'BCFR-M005',
    defectRelease: '25.07',
    reportBuild: '',
  }),
  trendsRecord({
    key: 'BCFR-M006',
    defectRelease: '25.07',
    reportBuild: 'MicroStrategy ONE September 2025',
  }),
]

describe('rebuildGeneratedSeries', () => {
  it('CAL-04 rebuilding twice from the same raw records is idempotent', () => {
    const records = planted()
    const first = rebuildGeneratedSeries(records, SAME_MONTH_CALENDAR_POLICY)
    const second = rebuildGeneratedSeries(records, SAME_MONTH_CALENDAR_POLICY)
    expect(first).toEqual(second)
    expect(first.digest).toBe(second.digest)
    expect(first.policyId).toBe(SAME_MONTH_CALENDAR_POLICY)
    expect(first.buckets).toEqual({
      '25.06': 2,
      '25.09': 1,
      '25.10': 1,
    })
  })

  it('CAL-04 generated plus unlabeled plus empty reportBuild equals the population', () => {
    const rebuild = rebuildGeneratedSeries(planted(), SAME_MONTH_CALENDAR_POLICY)
    expect(rebuild.population).toBe(6)
    expect(rebuild.generated).toBe(4)
    expect(rebuild.unlabeled).toBe(1)
    expect(rebuild.empty).toBe(1)
    expect(reconcileRebuild(rebuild)).toBe(true)
    expect(rebuild.generated + rebuild.unlabeled + rebuild.empty).toBe(rebuild.population)
    expect(rebuild.outOfWindow).toEqual({ '25.06': 2, '25.09': 1 })
    expect(rebuild.inWindow).toEqual({ '25.10': 1 })
    expect(isTrackedCalendarRelease('25.06')).toBe(false)
    expect(isTrackedCalendarRelease('25.09')).toBe(false)
    expect(isTrackedCalendarRelease('25.10')).toBe(true)
  })

  it('rebuilds from raw reportBuild and ignores derived tokens', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-M001',
        defectRelease: '25.07',
        reportBuild: '25.07',
      }),
    ]
    const rebuild = rebuildGeneratedSeries(records, SHIFTED_CALENDAR_POLICY)
    expect(rebuild.generated).toBe(0)
    expect(rebuild.unlabeled).toBe(1)
    expect(rebuild.buckets).toEqual({})
  })
})

describe('diffCalendarPolicies', () => {
  it('CAL-04 shows June leaving 25.07 generated and entering 25.06 without rewriting defectRelease', () => {
    const records = Object.freeze(planted().map((record) => Object.freeze({
      ...record,
      deliverySurface: Object.freeze([...record.deliverySurface]),
      capability: Object.freeze([...record.capability]),
    })))
    const snapshot = records.map((record) => record.defectRelease)
    const report = diffCalendarPolicies(records, SHIFTED_CALENDAR_POLICY, SAME_MONTH_CALENDAR_POLICY)
    expect(report.beforePolicy).toBe(SHIFTED_CALENDAR_POLICY)
    expect(report.afterPolicy).toBe(SAME_MONTH_CALENDAR_POLICY)
    expect(report.before.buckets).toEqual({
      '25.07': 2,
      '25.10': 1,
      '25.11': 1,
    })
    expect(report.after.buckets).toEqual({
      '25.06': 2,
      '25.09': 1,
      '25.10': 1,
    })
    expect(report.moved).toEqual([
      { calendar: '25.06', before: 0, after: 2 },
      { calendar: '25.07', before: 2, after: 0 },
      { calendar: '25.09', before: 0, after: 1 },
      { calendar: '25.10', before: 1, after: 1 },
      { calendar: '25.11', before: 1, after: 0 },
    ].filter((row) => row.before !== row.after))
    expect(report.before.inWindow).toEqual({ '25.10': 1, '25.11': 1 })
    expect(report.after.inWindow).toEqual({ '25.10': 1 })
    expect(report.after.outOfWindow).toEqual({ '25.06': 2, '25.09': 1 })
    expect(report.totalsReconcile).toBe(true)
    expect(records.map((record) => record.defectRelease)).toEqual(snapshot)
  })

  it('CAL-04 leaves a raw July assignment unchanged in the assignment series', () => {
    const records = planted()
    const report = diffCalendarPolicies(records, SHIFTED_CALENDAR_POLICY, SAME_MONTH_CALENDAR_POLICY)
    expect(assignmentBuckets(records)['25.07']).toBe(4)
    expect(report.assignment['25.07']).toBe(4)
    expect(report.assignment['26.07']).toBe(2)
    expect(report.after.buckets['25.07']).toBeUndefined()
    expect(records.filter((record) => record.defectRelease === '25.07')).toHaveLength(4)
  })
})

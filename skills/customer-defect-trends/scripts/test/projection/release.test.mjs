import { describe, expect, it } from 'vitest'
import { LEAD_TIME_CAPTION, projectReleases } from '../../lib/projection/release.mjs'
import { censusRecords } from './fixtures/census.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const CENSUS_CALENDAR_NAMES = [
  '23.03 (11.3.9)',
  '23.12 (11.3.12)',
  '24.03',
  '24.06',
  '24.12',
  '25.02',
  '25.03',
  '25.04',
  '25.05',
  '25.06',
  '25.06.01',
  '25.07',
  '25.08',
  '25.09',
  '25.10',
  '25.11',
  '25.12',
  '25.12.01',
  '26.01',
  '26.02',
  '26.03',
  '26.04',
  '26.05',
  '26.06',
  '26.07',
  '26.08',
  '26.09',
  '26.10',
  '26.12',
]

const CENSUS_STANDING_NAMES = [
  'Never',
  'Urgent Research',
  'Unscheduled',
  'Patch',
  'Roadmap',
  '27-H1',
  '',
]

const bucketNamed = (series, name) => series.buckets.find((bucket) => bucket.name === name)

describe('projectReleases', () => {
  it('projects census names oldest→newest, Never-first empty-last, without folding', () => {
    const records = censusRecords()
    expect(records).toHaveLength(936)
    const result = projectReleases(records)
    expect(result.caption).toBe(LEAD_TIME_CAPTION)
    expect(result.calendar.names).toEqual(CENSUS_CALENDAR_NAMES)
    expect(result.calendar.names).toEqual(result.calendar.buckets.map((bucket) => bucket.name))
    expect(result.calendar.names).toContain('25.06')
    expect(result.calendar.names).toContain('25.06.01')
    expect(result.calendar.names.indexOf('25.06')).not.toBe(result.calendar.names.indexOf('25.06.01'))
    expect(result.standing.names).toEqual(CENSUS_STANDING_NAMES)
    expect(result.standing.names).toEqual(result.standing.buckets.map((bucket) => bucket.name))
    expect(bucketNamed(result.standing, 'Unscheduled').volume).toBe(31)
    expect(bucketNamed(result.standing, '').volume).toBe(12)
    expect(bucketNamed(result.standing, 'Unscheduled').volume).not.toBe(
      bucketNamed(result.standing, '').volume,
    )
    expect(result.standing.names).toContain('27-H1')
    expect(result.calendar.names).not.toContain('27-H1')
    expect(bucketNamed(result.standing, '27-H1').series).toBe('standing')
  })

  it('keeps an open-only calendar bucket as an aligned 0-Done lead-time gap', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: '26.07',
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const result = projectReleases(records)
    expect(result.calendar.names).toEqual(['26.07'])
    expect(result.standing.names).toEqual([])
    expect(result.calendar.buckets[0]).toMatchObject({
      name: '26.07',
      series: 'calendar',
      volume: 1,
      nOpen: 1,
      nDone: 0,
      leadTime: { nDone: 0, medianDays: null, p75Days: null },
    })
  })

  it('computes lead time from Done clocks only', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: '26.07',
        statusCategory: 'done',
        created: '2026-01-01T00:00:00.000Z',
        firstToDoneAt: '2026-01-11T00:00:00.000Z',
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: '26.07',
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const bucket = projectReleases(records).calendar.buckets[0]
    expect(bucket.volume).toBe(2)
    expect(bucket.nDone).toBe(1)
    expect(bucket.leadTime).toEqual({ nDone: 1, medianDays: 10, p75Days: 10 })
  })

  it('uses bucket volume as the regression-rate denominator', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: 'Never',
        regression: true,
        statusCategory: 'done',
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: 'Never',
        regression: false,
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const bucket = projectReleases(records).standing.buckets[0]
    expect(bucket.regression).toEqual({ count: 1, rate: 0.5 })
  })

  it('splits escalated independently of regression', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: 'Never',
        escalated: true,
        regression: false,
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: 'Never',
        escalated: false,
        regression: true,
      }),
      trendsRecord({
        key: 'BCFR-T003',
        defectRelease: 'Never',
        escalated: false,
        regression: false,
      }),
    ]
    const bucket = projectReleases(records).standing.buckets[0]
    expect(bucket.splits.escalated.yes.volume + bucket.splits.escalated.no.volume).toBe(bucket.volume)
    expect(bucket.splits.escalated.yes.volume).toBe(1)
    expect(bucket.splits.escalated.yes.regression).toEqual({ count: 0, rate: 0 })
    expect(bucket.splits.regression.yes.volume).toBe(1)
    expect(bucket.splits.regression.yes).not.toHaveProperty('regression')
    expect(bucket.splits.regression.no).not.toHaveProperty('regression')
  })

  it('does not mutate input records', () => {
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      defectRelease: '26.07',
      deliverySurface: Object.freeze(['Library-Report']),
    }))
    const records = Object.freeze([record])
    const result = projectReleases(records)
    expect(result.calendar.names).toEqual(['26.07'])
    expect(record.defectRelease).toBe('26.07')
    expect(record.deliverySurface).toEqual(['Library-Report'])
    expect(records[0]).toBe(record)
  })

  it('groups prototype-property release names without throwing', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', defectRelease: 'constructor' }),
      trendsRecord({ key: 'BCFR-T002', defectRelease: '__proto__' }),
    ]
    const result = projectReleases(records)
    expect(result.standing.names).toEqual(['__proto__', 'constructor'])
    expect(result.calendar.names).toEqual([])
  })
})

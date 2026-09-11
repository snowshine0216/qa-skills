import { describe, expect, it } from 'vitest'
import { summarizeLeadTimes } from '../../lib/clock/leadTime.mjs'
import { LEAD_TIME_CAPTION, projectReleases } from '../../lib/projection/release.mjs'
import { parseBuildNumber } from '../../lib/series/buildNumber.mjs'
import { isTrackedCalendarRelease } from '../../lib/series/defectRelease.mjs'
import { censusRecords, RESEARCH_02_RELEASE_COUNTS } from './fixtures/census.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const CENSUS_CALENDAR_NAMES = [
  '25.10',
  '25.11',
  '25.12',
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
    expect(result.calendar.names).not.toContain('25.06')
    expect(result.calendar.names).not.toContain('25.06.01')
    expect(result.calendar.names).not.toContain('25.12.01')
    expect(result.calendar.names).not.toContain('25.09')
    expect(result.calendar.names).not.toContain('26.12')
    expect(result.standing.names).toEqual(CENSUS_STANDING_NAMES)
    expect(result.standing.names).not.toContain('26.12')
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
      leadTime: {
        nDone: 0,
        nLeadTimeMeasured: 0,
        nMissingDuration: 0,
        nInvalidDuration: 0,
        medianDays: null,
        p75Days: null,
      },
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
    expect(bucket.leadTime).toEqual({
      nDone: 1,
      nLeadTimeMeasured: 1,
      nMissingDuration: 0,
      nInvalidDuration: 0,
      medianDays: 10,
      p75Days: 10,
    })
  })

  it('reconciles mixed measured, missing, invalid, and open into bucket leadTime counts', () => {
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
        statusCategory: 'done',
        created: '2026-01-01T00:00:00.000Z',
        firstToDoneAt: null,
      }),
      trendsRecord({
        key: 'BCFR-T003',
        defectRelease: '26.07',
        statusCategory: 'done',
        created: '2026-01-21T00:00:00.000Z',
        firstToDoneAt: '2026-01-11T00:00:00.000Z',
      }),
      trendsRecord({
        key: 'BCFR-T004',
        defectRelease: '26.07',
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const bucket = projectReleases(records).calendar.buckets[0]
    expect(bucket.volume).toBe(4)
    expect(bucket.nDone).toBe(3)
    expect(bucket.nOpen).toBe(1)
    expect(bucket.leadTime).toEqual(summarizeLeadTimes(records))
    expect(bucket.leadTime).toEqual({
      nDone: 3,
      nLeadTimeMeasured: 1,
      nMissingDuration: 1,
      nInvalidDuration: 1,
      medianDays: 10,
      p75Days: 10,
    })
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

  it('unions generated-only calendar tokens and counts generated vs unlabeled', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
      }),
      trendsRecord({
        key: 'BCFR-T003',
        defectRelease: 'Never',
        reportBuild: 'MicroStrategy ONE November 2025',
      }),
      trendsRecord({
        key: 'BCFR-T004',
        defectRelease: '26.07',
        reportBuild: '11.4.1200.01506',
      }),
      trendsRecord({
        key: 'BCFR-T005',
        defectRelease: '26.07',
        reportBuild: '',
      }),
    ]
    const result = projectReleases(records)
    expect(result.calendar.names).toEqual(['25.10', '25.11', '26.07'])
    expect(result.calendar.generatedUnlabeled).toBe(1)
    expect(bucketNamed(result.calendar, '25.10')).toMatchObject({
      name: '25.10',
      volume: 0,
      generated: 2,
      generatedSplits: {
        escalated: { yes: 0, no: 2 },
        regression: { yes: 0, no: 2 },
      },
    })
    const generatedOnly = bucketNamed(result.calendar, '25.10')
    expect(generatedOnly.generatedSplits.escalated.yes + generatedOnly.generatedSplits.escalated.no)
      .toBe(generatedOnly.generated)
    expect(generatedOnly.generatedSplits.regression.yes + generatedOnly.generatedSplits.regression.no)
      .toBe(generatedOnly.generated)
    expect(bucketNamed(result.calendar, '25.11')).toMatchObject({
      name: '25.11',
      volume: 0,
      generated: 1,
    })
    expect(bucketNamed(result.calendar, '26.07')).toMatchObject({
      name: '26.07',
      volume: 4,
      generated: 0,
    })
    expect(result.standing.names).toEqual(['Never'])
    expect(bucketNamed(result.standing, 'Never').volume).toBe(1)
    expect(bucketNamed(result.standing, 'Never')).not.toHaveProperty('generated')
    expect(bucketNamed(result.standing, 'Never')).not.toHaveProperty('generatedSplits')
  })

  it('splits generated members by Escalated and Regression independently of assignment volume', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: 'Never',
        reportBuild: 'MicroStrategy ONE October 2025',
        escalated: true,
        regression: true,
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
        escalated: false,
        regression: true,
      }),
      trendsRecord({
        key: 'BCFR-T003',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
        escalated: false,
        regression: false,
      }),
    ]
    const bucket = bucketNamed(projectReleases(records).calendar, '25.10')
    expect(bucket.volume).toBe(0)
    expect(bucket.generated).toBe(3)
    expect(bucket.generatedSplits).toEqual({
      escalated: { yes: 1, no: 2 },
      regression: { yes: 2, no: 1 },
    })
    expect(bucket.generatedSplits.escalated.yes + bucket.generatedSplits.escalated.no)
      .toBe(bucket.generated)
    expect(bucket.generatedSplits.regression.yes + bucket.generatedSplits.regression.no)
      .toBe(bucket.generated)
  })

  it('leaves census calendar names unchanged when reportBuild is empty', () => {
    const result = projectReleases(censusRecords())
    expect(result.calendar.names).toEqual(CENSUS_CALENDAR_NAMES)
    expect(result.calendar.generatedUnlabeled).toBe(0)
    expect(result.calendar.buckets.every((bucket) => bucket.generated === 0)).toBe(true)
  })

  it('CAL-03 keeps planted Defect Release 25.07 as assignment volume', () => {
    expect(RESEARCH_02_RELEASE_COUNTS['25.07']).toBe(25)
    const assigned = censusRecords().filter((record) => record.defectRelease === '25.07')
    expect(assigned).toHaveLength(25)
    expect(assigned.every((record) => record.reportBuild === '')).toBe(true)
    const result = projectReleases(censusRecords())
    expect(result.calendar.names).not.toContain('25.07')
    expect(censusRecords().filter((record) => record.defectRelease === '25.07')).toHaveLength(25)
  })

  it('parses June and October independently of chart-window inclusion', () => {
    expect(parseBuildNumber('MicroStrategy ONE June 2025').calendar).toBe('25.06')
    expect(parseBuildNumber('MicroStrategy ONE October 2025').calendar).toBe('25.10')
    expect(isTrackedCalendarRelease('25.06')).toBe(false)
    expect(isTrackedCalendarRelease('25.10')).toBe(true)
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: '25.07',
        reportBuild: 'MicroStrategy ONE June 2025',
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: '26.07',
        reportBuild: 'MicroStrategy ONE October 2025',
      }),
    ]
    const result = projectReleases(records)
    expect(result.calendar.names).toEqual(['25.10', '26.07'])
    expect(result.calendar.names).not.toContain('25.06')
    expect(result.calendar.names).not.toContain('25.07')
    expect(result.calendar.names).not.toContain('25.09')
    expect(bucketNamed(result.calendar, '25.10')).toMatchObject({ volume: 0, generated: 1 })
    expect(bucketNamed(result.calendar, '26.07')).toMatchObject({ volume: 1, generated: 0 })
    expect(records[0].defectRelease).toBe('25.07')
    expect(records[1].defectRelease).toBe('26.07')
  })

  it('attaches calendar featuresReleased and churnLoc from optional delivery stats', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }),
      trendsRecord({ key: 'BCFR-T002', defectRelease: '26.01' }),
    ]
    const result = projectReleases(records, {
      featuresByCalendar: { '25.12': 18 },
      churnByCalendar: { '25.12': 1234, '26.01': null },
    })
    expect(bucketNamed(result.calendar, '25.12')).toMatchObject({
      featuresReleased: 18,
      churnLoc: 1234,
    })
    expect(bucketNamed(result.calendar, '26.01')).toMatchObject({
      featuresReleased: 0,
      churnLoc: null,
    })
  })

  it('defaults missing delivery overlays to zero features and null churn', () => {
    const bucket = projectReleases([
      trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }),
    ]).calendar.buckets[0]
    expect(bucket.featuresReleased).toBe(0)
    expect(bucket.churnLoc).toBeNull()
  })
})

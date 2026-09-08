import { describe, expect, it } from 'vitest'
import { diffAxes } from '../../lib/migration/axes.mjs'
import { DIFF_AXES } from '../../lib/migration/schema.mjs'
import {
  CURRENT_CALENDAR_POLICY,
  SHIFTED_CALENDAR_POLICY,
} from '../../lib/series/calendarPolicy.mjs'
import { axisRecord, calendarPlant } from './fixtures/bundles.mjs'

const freeze = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map(freeze))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, freeze(nested)]),
    ))
  }
  return value
}

describe('diffAxes', () => {
  it('lists population added, removed, and unchanged keys', () => {
    const before = freeze({
      records: [axisRecord({ key: 'BCFR-A001' }), axisRecord({ key: 'BCFR-A002' })],
    })
    const after = freeze({
      records: [axisRecord({ key: 'BCFR-A002' }), axisRecord({ key: 'BCFR-A003' })],
    })
    const snapshot = JSON.stringify(before)
    const diff = diffAxes(before, after)
    expect(diff.population.added).toEqual(['BCFR-A003'])
    expect(diff.population.removed).toEqual(['BCFR-A001'])
    expect(diff.population.unchanged).toEqual(['BCFR-A002'])
    expect(JSON.stringify(before)).toBe(snapshot)
    expect(DIFF_AXES).toContain('population')
  })

  it('records calendar policies and keeps July assignment when only the generated parser changes', () => {
    const records = freeze(calendarPlant())
    const before = { calendarPolicy: SHIFTED_CALENDAR_POLICY, records }
    const after = { calendarPolicy: CURRENT_CALENDAR_POLICY, records }
    const diff = diffAxes(before, after)
    expect(diff.calendar.beforePolicy).toBe(SHIFTED_CALENDAR_POLICY)
    expect(diff.calendar.afterPolicy).toBe(CURRENT_CALENDAR_POLICY)
    expect(diff.calendar.policyDiff.beforePolicy).toBe(SHIFTED_CALENDAR_POLICY)
    expect(diff.calendar.policyDiff.afterPolicy).toBe(CURRENT_CALENDAR_POLICY)
    expect(diff.calendar.assignment.before['25.07']).toBe(4)
    expect(diff.calendar.assignment.after['25.07']).toBe(4)
    expect(diff.calendar.policyDiff.assignment['25.07']).toBe(4)
    expect(records.filter((record) => record.defectRelease === '25.07')).toHaveLength(4)
  })

  it('lists a firstToDoneAt change and exposes lead-time duration counts', () => {
    const before = {
      records: [
        axisRecord({ key: 'BCFR-T001', firstToDoneAt: '2026-01-11T00:00:00.000Z' }),
        axisRecord({ key: 'BCFR-T002', firstToDoneAt: null }),
        axisRecord({
          key: 'BCFR-T003',
          created: '2026-01-21T00:00:00.000Z',
          firstToDoneAt: '2026-01-11T00:00:00.000Z',
        }),
      ],
    }
    const after = {
      records: [
        axisRecord({ key: 'BCFR-T001', firstToDoneAt: '2026-02-01T00:00:00.000Z' }),
        axisRecord({ key: 'BCFR-T002', firstToDoneAt: null }),
        axisRecord({
          key: 'BCFR-T003',
          created: '2026-01-21T00:00:00.000Z',
          firstToDoneAt: '2026-01-11T00:00:00.000Z',
        }),
      ],
    }
    const diff = diffAxes(before, after)
    expect(diff.timing.firstToDoneAtChanges).toEqual([
      {
        key: 'BCFR-T001',
        before: '2026-01-11T00:00:00.000Z',
        after: '2026-02-01T00:00:00.000Z',
      },
    ])
    expect(diff.timing.before).toMatchObject({
      nLeadTimeMeasured: expect.any(Number),
      nMissingDuration: expect.any(Number),
      nInvalidDuration: expect.any(Number),
    })
    expect(diff.timing.after.nMissingDuration).toBe(1)
    expect(diff.timing.after.nInvalidDuration).toBe(1)
    expect(diff.timing.before.nDone).toBe(3)
  })

  it('moves conflicted and proposed counts without inventing reviewers', () => {
    const records = [axisRecord({ key: 'BCFR-C001' }), axisRecord({ key: 'BCFR-C002' })]
    const before = {
      records,
      decisions: { 'BCFR-C001': 'proposed', 'BCFR-C002': 'proposed' },
    }
    const after = {
      records,
      decisions: { 'BCFR-C001': 'conflicted', 'BCFR-C002': 'proposed' },
    }
    const diff = diffAxes(before, after)
    expect(diff.classification.beforeCounts.proposed).toBe(2)
    expect(diff.classification.beforeCounts.conflicted ?? 0).toBe(0)
    expect(diff.classification.afterCounts.conflicted).toBe(1)
    expect(diff.classification.afterCounts.proposed).toBe(1)
    expect(JSON.stringify(diff.classification)).not.toMatch(/reviewer/)
  })

  it('counts truncated and unknown evidence against complete', () => {
    const records = [
      axisRecord({ key: 'BCFR-E001' }),
      axisRecord({ key: 'BCFR-E002' }),
      axisRecord({ key: 'BCFR-E003' }),
    ]
    const before = {
      records,
      evidence: {
        'BCFR-E001': { status: 'complete' },
        'BCFR-E002': { status: 'unknown' },
        'BCFR-E003': { status: 'truncated' },
      },
    }
    const after = {
      records,
      evidence: {
        'BCFR-E001': { status: 'complete' },
        'BCFR-E002': { status: 'complete' },
        'BCFR-E003': { status: 'optional-unavailable' },
      },
    }
    const diff = diffAxes(before, after)
    expect(diff['source-completeness'].beforeCounts).toMatchObject({
      complete: 1,
      unknown: 1,
      truncated: 1,
    })
    expect(diff['source-completeness'].afterCounts).toMatchObject({
      complete: 2,
      'optional-unavailable': 1,
      truncated: 0,
      unknown: 0,
    })
  })
})

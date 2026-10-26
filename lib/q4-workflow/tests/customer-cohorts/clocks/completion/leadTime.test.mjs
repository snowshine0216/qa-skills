import { describe, expect, it } from 'vitest'
import { aggregateLeadTime, leadTimeDays, summarizeLeadTimes } from '../../../../customer-cohorts/clocks/completion/leadTime.mjs'

const doneRecord = (created, firstToDoneAt) => ({
  created,
  firstToDoneAt,
  statusCategory: 'done',
})

describe('leadTimeDays', () => {
  it('returns calendar days from created to firstToDoneAt for a Done record', () => {
    expect(leadTimeDays(doneRecord(
      '2026-01-01T00:00:00.000Z',
      '2026-01-11T00:00:00.000Z',
    ))).toBe(10)
  })

  it('returns null for an open new ticket even when firstToDoneAt is set', () => {
    expect(leadTimeDays({
      created: '2026-01-01T00:00:00.000Z',
      firstToDoneAt: '2026-01-11T00:00:00.000Z',
      statusCategory: 'new',
    })).toBeNull()
  })

  it('returns null for an indeterminate ticket even when clocks are present', () => {
    expect(leadTimeDays({
      created: '2026-01-01T00:00:00.000Z',
      firstToDoneAt: '2026-01-11T00:00:00.000Z',
      statusCategory: 'indeterminate',
    })).toBeNull()
  })

  it('returns null when Done but firstToDoneAt is null', () => {
    expect(leadTimeDays(doneRecord('2026-01-01T00:00:00.000Z', null))).toBeNull()
  })

  it('returns null when Done but a clock is invalid', () => {
    expect(leadTimeDays(doneRecord('not-a-date', '2026-01-11T00:00:00.000Z'))).toBeNull()
    expect(leadTimeDays(doneRecord('2026-01-01T00:00:00.000Z', 'bogus'))).toBeNull()
  })

  it('does not mutate the record', () => {
    const record = Object.freeze(doneRecord(
      '2026-01-01T00:00:00.000Z',
      '2026-01-11T00:00:00.000Z',
    ))
    expect(leadTimeDays(record)).toBe(10)
  })
})

describe('aggregateLeadTime', () => {
  it('returns median 6 and p75 8 for five sorted days', () => {
    expect(aggregateLeadTime([2, 4, 6, 8, 10])).toEqual({
      nDone: 5,
      medianDays: 6,
      p75Days: 8,
    })
  })

  it('returns median 4 and p75 5 for four even-n days', () => {
    expect(aggregateLeadTime([1, 3, 5, 7])).toEqual({
      nDone: 4,
      medianDays: 4,
      p75Days: 5,
    })
  })

  it('returns that value for both median and p75 when n is 1', () => {
    expect(aggregateLeadTime([10])).toEqual({
      nDone: 1,
      medianDays: 10,
      p75Days: 10,
    })
  })

  it('returns a 0-Done gap with null median and p75', () => {
    expect(aggregateLeadTime([])).toEqual({
      nDone: 0,
      medianDays: null,
      p75Days: null,
    })
  })

  it('does not mutate a frozen input array', () => {
    const days = Object.freeze([2, 4, 6, 8, 10])
    expect(aggregateLeadTime(days)).toEqual({
      nDone: 5,
      medianDays: 6,
      p75Days: 8,
    })
    expect(days).toEqual([2, 4, 6, 8, 10])
  })
})

describe('summarizeLeadTimes', () => {
  it('summarizeLeadTimes mixed measured/missing/invalid/open', () => {
    const records = Object.freeze([
      Object.freeze(doneRecord('2026-01-01T00:00:00.000Z', '2026-01-11T00:00:00.000Z')),
      Object.freeze(doneRecord('2026-01-01T00:00:00.000Z', '2026-01-21T00:00:00.000Z')),
      Object.freeze(doneRecord('2026-01-01T00:00:00.000Z', null)),
      Object.freeze(doneRecord('2026-01-21T00:00:00.000Z', '2026-01-11T00:00:00.000Z')),
      Object.freeze({
        created: '2026-01-01T00:00:00.000Z',
        firstToDoneAt: '2026-01-11T00:00:00.000Z',
        statusCategory: 'new',
      }),
    ])
    expect(summarizeLeadTimes(records)).toEqual({
      nDone: 4,
      nLeadTimeMeasured: 2,
      nMissingDuration: 1,
      nInvalidDuration: 1,
      medianDays: 15,
      p75Days: 20,
    })
    expect(records[3].firstToDoneAt).toBe('2026-01-11T00:00:00.000Z')
  })

  it('classifies sidecar durationStatus and ignores malformed measured days', () => {
    const records = Object.freeze([
      Object.freeze({ statusCategory: 'done', durationStatus: 'measured', durationDays: 4 }),
      Object.freeze({ statusCategory: 'done', durationStatus: 'missing', durationDays: null }),
      Object.freeze({
        currentStatusCategory: 'done',
        durationStatus: 'invalid',
        durationDays: -3,
      }),
      Object.freeze({
        statusCategory: 'new',
        durationStatus: 'not-applicable',
        durationDays: null,
        firstToDoneAt: '2026-01-11T00:00:00.000Z',
      }),
      Object.freeze({ statusCategory: 'done', durationStatus: 'measured', durationDays: Number.NaN }),
    ])
    expect(summarizeLeadTimes(records)).toEqual({
      nDone: 4,
      nLeadTimeMeasured: 2,
      nMissingDuration: 1,
      nInvalidDuration: 1,
      medianDays: 4,
      p75Days: 4,
    })
  })

  it('returns zero counts when there are no records', () => {
    expect(summarizeLeadTimes([])).toEqual({
      nDone: 0,
      nLeadTimeMeasured: 0,
      nMissingDuration: 0,
      nInvalidDuration: 0,
      medianDays: null,
      p75Days: null,
    })
  })
})

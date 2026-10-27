import { describe, expect, it } from 'vitest'
import { defaultStatusMapping } from '../../../../customer-cohorts/clocks/completion/mapping.mjs'
import { deriveTiming } from '../../../../customer-cohorts/clocks/completion/timing.mjs'
import { summarizeLeadTimes } from '../../../../customer-cohorts/clocks/completion/leadTime.mjs'

const statusChange = (created, toString, fromString) => ({
  created,
  items: [{ field: 'status', fromString, toString }],
})

const timingInput = (overrides = {}) => ({
  key: 'BCFR-S001',
  created: '2026-01-01T00:00:00.000Z',
  statusCategory: 'done',
  statusName: 'Done',
  changelog: [],
  resolutiondate: null,
  snapshotAt: '2026-05-01T00:00:00.000Z',
  mapping: defaultStatusMapping(),
  ...overrides,
})

describe('deriveTiming', () => {
  it('REF-04 Closed issue reopens and later closes again', () => {
    const changelog = [
      statusChange('2026-01-12T00:00:00.000Z', 'Done', 'In Progress'),
      statusChange('2026-01-13T00:00:00.000Z', 'Reopened', 'Done'),
      statusChange('2026-01-20T00:00:00.000Z', 'Done', 'Reopened'),
    ]
    const timing = deriveTiming(timingInput({ changelog }))
    expect(timing.firstCompletionAt).toBe('2026-01-12T00:00:00.000Z')
    expect(timing.latestCompletionAt).toBe('2026-01-20T00:00:00.000Z')
    expect(timing.reopenCount).toBe(1)
    expect(timing.firstCompletionProvenance).toBe('changelog')
    expect(timing.durationStatus).toBe('measured')
    expect(timing.durationDays).toBe(11)
    expect(timing.openAgeDays).toBeNull()
    expect(timing.historyComplete).toBe(true)
  })

  it('keeps historical first completion when currently open and marks duration not-applicable', () => {
    const changelog = [
      statusChange('2026-01-12T08:00:00.000Z', 'Done', 'In Progress'),
      statusChange('2026-01-13T00:00:00.000Z', 'Reopened', 'Done'),
    ]
    const timing = deriveTiming(timingInput({
      statusCategory: 'indeterminate',
      statusName: 'Reopened',
      changelog,
    }))
    expect(timing.firstCompletionAt).toBe('2026-01-12T08:00:00.000Z')
    expect(timing.latestCompletionAt).toBe('2026-01-12T08:00:00.000Z')
    expect(timing.reopenCount).toBe(1)
    expect(timing.durationStatus).toBe('not-applicable')
    expect(timing.durationDays).toBeNull()
    expect(timing.openAgeDays).toBe(120)
    expect(timing.currentStatusCategory).toBe('indeterminate')
    expect(summarizeLeadTimes([{
      statusCategory: timing.currentStatusCategory,
      durationStatus: timing.durationStatus,
      durationDays: timing.durationDays,
      created: '2026-01-01T00:00:00.000Z',
      firstToDoneAt: timing.firstCompletionAt,
    }])).toMatchObject({
      nDone: 0,
      nLeadTimeMeasured: 0,
      nMissingDuration: 0,
      nInvalidDuration: 0,
    })
  })

  it('marks a negative duration invalid and excludes it from median', () => {
    const timing = deriveTiming(timingInput({
      created: '2026-01-21T00:00:00.000Z',
      changelog: [statusChange('2026-01-11T00:00:00.000Z', 'Done', 'In Progress')],
    }))
    expect(timing.durationStatus).toBe('invalid')
    expect(timing.durationDays).toBeNull()
    expect(timing.firstCompletionAt).toBe('2026-01-11T00:00:00.000Z')
    expect(summarizeLeadTimes([{
      statusCategory: 'done',
      durationStatus: timing.durationStatus,
      durationDays: timing.durationDays,
      created: '2026-01-21T00:00:00.000Z',
      firstToDoneAt: timing.firstCompletionAt,
    }])).toMatchObject({
      nDone: 1,
      nLeadTimeMeasured: 0,
      nInvalidDuration: 1,
      medianDays: null,
      p75Days: null,
    })
  })

  it('uses resolutiondate-fallback when complete history has no Done event and currently done', () => {
    const timing = deriveTiming(timingInput({
      changelog: [statusChange('2026-01-11T00:00:00.000Z', 'In Progress', 'To Do')],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    }))
    expect(timing.firstCompletionAt).toBe('2026-01-18T12:00:00.000Z')
    expect(timing.latestCompletionAt).toBe('2026-01-18T12:00:00.000Z')
    expect(timing.firstCompletionProvenance).toBe('resolutiondate-fallback')
    expect(timing.durationStatus).toBe('measured')
    expect(timing.historyComplete).toBe(true)
  })

  it('does not fall back when changelog is undefined', () => {
    const input = timingInput({
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })
    delete input.changelog
    const timing = deriveTiming(input)
    expect(timing.firstCompletionAt).toBeNull()
    expect(timing.latestCompletionAt).toBeNull()
    expect(timing.firstCompletionProvenance).toBe('none')
    expect(timing.historyComplete).toBe(false)
    expect(timing.durationStatus).toBe('missing')
  })

  it('does not treat an unmapped Closed status name as completion', () => {
    const timing = deriveTiming(timingInput({
      statusName: 'Closed',
      changelog: [statusChange('2026-01-12T08:00:00.000Z', 'Closed', 'In Progress')],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    }))
    expect(timing.firstCompletionAt).toBe('2026-01-18T12:00:00.000Z')
    expect(timing.firstCompletionProvenance).toBe('resolutiondate-fallback')
    expect(timing.reopenCount).toBe(0)
  })

  it('returns exact timing sidecar keys and does not mutate input', () => {
    const changelog = Object.freeze([
      Object.freeze(statusChange('2026-01-20T00:00:00.000Z', 'Done', 'In Progress')),
      Object.freeze(statusChange('2026-01-12T08:00:00.000Z', 'Done', 'To Do')),
    ])
    const input = Object.freeze(timingInput({ changelog }))
    const timing = deriveTiming(input)
    expect(Object.keys(timing)).toEqual([
      'schemaVersion',
      'key',
      'snapshotAt',
      'firstCompletionAt',
      'latestCompletionAt',
      'reopenCount',
      'currentStatusCategory',
      'openAgeDays',
      'firstCompletionProvenance',
      'durationDays',
      'durationStatus',
      'historyComplete',
    ])
    expect(timing.schemaVersion).toBe('customer-defect-trends-timing/v1')
    expect(timing.key).toBe('BCFR-S001')
    expect(timing.snapshotAt).toBe('2026-05-01T00:00:00.000Z')
    expect(timing.firstCompletionAt).toBe('2026-01-12T08:00:00.000Z')
    expect(changelog.map((entry) => entry.created)).toEqual([
      '2026-01-20T00:00:00.000Z',
      '2026-01-12T08:00:00.000Z',
    ])
  })
})

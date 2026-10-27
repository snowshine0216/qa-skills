import { describe, expect, it } from 'vitest'
import { firstToDoneAt } from '../../../../customer-cohorts/clocks/completion/firstToDone.mjs'
import { defaultStatusMapping } from '../../../../customer-cohorts/clocks/completion/mapping.mjs'
import { deriveTiming } from '../../../../customer-cohorts/clocks/completion/timing.mjs'

const history = (created, toString, field = 'status') => ({
  created,
  items: [{ field, toString }],
})

describe('firstToDoneAt', () => {
  it('uses the first changelog status transition into Done and ignores a later return', () => {
    const changelog = [
      history('2026-01-10T00:00:00.000Z', 'In Progress'),
      history('2026-01-12T08:00:00.000Z', 'Done'),
      history('2026-01-13T00:00:00.000Z', 'Reopened'),
      history('2026-01-20T00:00:00.000Z', 'Done'),
    ]
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog,
      resolutiondate: '2026-01-20T00:00:00.000Z',
    })).toBe('2026-01-12T08:00:00.000Z')
  })

  it('REF-03 Completion events arrive unsorted — earliest valid qualifying event is selected', () => {
    const changelog = Object.freeze([
      history('2026-01-20T00:00:00.000Z', 'Done'),
      history('2026-01-12T08:00:00.000Z', 'Done'),
      history('2026-01-18T00:00:00.000Z', 'In Progress'),
    ])
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog,
      mapping: defaultStatusMapping(),
    })).toBe('2026-01-12T08:00:00.000Z')
    expect(changelog[0].created).toBe('2026-01-20T00:00:00.000Z')
  })

  it('REF-02 Previously timed issue gets corrected/earlier history', () => {
    const changelog = [
      history('2026-04-01T00:00:00.000Z', 'Done'),
      history('2026-01-05T00:00:00.000Z', 'Done'),
    ]
    const input = {
      key: 'BCFR-S001',
      created: '2026-01-01T00:00:00.000Z',
      statusCategory: 'done',
      statusName: 'Done',
      changelog,
      resolutiondate: '2026-04-01T00:00:00.000Z',
      snapshotAt: '2026-05-01T00:00:00.000Z',
    }
    expect(firstToDoneAt(input)).toBe('2026-01-05T00:00:00.000Z')
    expect(deriveTiming(input).firstCompletionAt).toBe('2026-01-05T00:00:00.000Z')
    expect(deriveTiming(input).latestCompletionAt).toBe('2026-04-01T00:00:00.000Z')
  })

  it('falls back to resolutiondate when currently Done and no status item exists', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: [history('2026-01-11T00:00:00.000Z', 'In Progress')],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })).toBe('2026-01-18T12:00:00.000Z')
  })

  it('skips completion events with missing or invalid created timestamps', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: [
        { created: 'not-a-date', items: [{ field: 'status', toString: 'Done' }] },
        { created: '', items: [{ field: 'status', toString: 'Done' }] },
        { items: [{ field: 'status', toString: 'Done' }] },
        history('2026-01-12T08:00:00.000Z', 'Done'),
      ],
    })).toBe('2026-01-12T08:00:00.000Z')
  })

  it('does not fall back to resolutiondate when changelog is undefined', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })).toBeNull()
  })

  it('does not treat an unmapped Closed status name as completion', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: [history('2026-01-12T08:00:00.000Z', 'Closed')],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })).toBe('2026-01-18T12:00:00.000Z')
  })

  it('does not fall back to an invalid resolutiondate', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: [],
      resolutiondate: 'not-a-date',
    })).toBeNull()
  })

  it('returns null for an open ticket even if resolutiondate is present', () => {
    expect(firstToDoneAt({
      statusCategory: 'new',
      changelog: [],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })).toBeNull()
  })

  it('returns null when currently Done but changelog and resolutiondate are missing', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: { histories: [] },
      resolutiondate: null,
    })).toBeNull()
  })

  it('accepts changelog.values from the Jira changelog endpoint', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: { values: [history('2026-03-01T00:00:00.000Z', 'Done')] },
      resolutiondate: '2026-03-02T00:00:00.000Z',
    })).toBe('2026-03-01T00:00:00.000Z')
  })

  it('does not mutate changelog histories', () => {
    const changelog = Object.freeze([
      Object.freeze(history('2026-01-20T00:00:00.000Z', 'Done')),
      Object.freeze(history('2026-01-12T08:00:00.000Z', 'Done')),
    ])
    expect(firstToDoneAt({ statusCategory: 'done', changelog })).toBe('2026-01-12T08:00:00.000Z')
    expect(changelog.map((entry) => entry.created)).toEqual([
      '2026-01-20T00:00:00.000Z',
      '2026-01-12T08:00:00.000Z',
    ])
  })
})

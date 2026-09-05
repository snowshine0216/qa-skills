import { describe, expect, it } from 'vitest'
import { firstToDoneAt } from '../../lib/clock/firstToDone.mjs'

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

  it('falls back to resolutiondate when currently Done and no status item exists', () => {
    expect(firstToDoneAt({
      statusCategory: 'done',
      changelog: [history('2026-01-11T00:00:00.000Z', 'In Progress')],
      resolutiondate: '2026-01-18T12:00:00.000Z',
    })).toBe('2026-01-18T12:00:00.000Z')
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
})

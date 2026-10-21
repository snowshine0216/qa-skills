import { describe, expect, it } from 'vitest'
import { buildNoProgressReminderCard } from '../../../lib/notification/reminder/card.mjs'

const row = (index) => ({ issueKey: `BCVE-${index}`, summary: 'Fixture', jiraUrl: `https://jira.test/${index}`,
  currentAssignee: null, responsibleQe: { accountId: `qe-${index}`, displayName: index === 1 ? '<at>bad</at>@person' : `QE ${index}` },
  lastMeaningfulProgressAt: '2026-10-01T00:00:00.000Z', inactivityDays: 14 + index })

describe('no-progress reminder card', () => {
  it('links the immutable snapshot and all groups without emitting mentions', () => {
    const snapshot = { id: 'a'.repeat(64), kind: 'reminder', asOf: '2026-11-09T01:00:00.000Z',
      sourceRevision: 'hour-9', rows: Array.from({ length: 75 }, (_, index) => row(index + 1)) }
    const card = buildNoProgressReminderCard({ snapshot, operationalBaseUrl: 'https://triage.test/' , nextAt: '2026-11-23T01:00:00.000Z' })
    const serialized = JSON.stringify(card.payload)
    expect(serialized).toContain('No progress ≥14 days')
    expect(serialized).toContain('75')
    expect(serialized).toContain('59 remaining QE groups · 59 issues')
    expect(serialized).toContain('view=no-progress')
    expect(serialized).toContain('responsibleQe=qe-1')
    expect(serialized).toContain('23 Nov 2026')
    expect(serialized).not.toContain('msteams')
    expect(serialized).not.toContain('<at>')
    expect(card.mentions).toEqual([])
  })
})

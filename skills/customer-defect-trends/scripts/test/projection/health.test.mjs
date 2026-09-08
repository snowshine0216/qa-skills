import { describe, expect, it } from 'vitest'
import { CALENDAR_POLICY_CAPTION, projectHealth } from '../../lib/projection/health.mjs'
import { CURRENT_CALENDAR_POLICY } from '../../lib/series/calendarPolicy.mjs'

const snapshot = (value) => JSON.stringify(value)

describe('projectHealth', () => {
  it('copies pointer identity, calendar policy caption, and mapped source failures', () => {
    const pointer = {
      snapshotId: 'snap-health',
      reviewRevision: 3,
      refreshStatus: 'complete',
      fullRefreshComplete: true,
      publishedAt: '2026-09-07T12:00:00.000Z',
    }
    const sourceFailures = [
      { source: 'jira', status: 'failed', reason: 'timeout', extra: 'drop-me' },
    ]
    const input = { pointer, current: pointer, sourceFailures }
    const before = snapshot(input)
    const health = projectHealth(input)
    expect(health.snapshotId).toBe('snap-health')
    expect(health.reviewRevision).toBe(3)
    expect(health.refreshStatus).toBe('complete')
    expect(health.fullRefreshComplete).toBe(true)
    expect(health.lastSuccessfulRefreshAt).toBe('2026-09-07T12:00:00.000Z')
    expect(health.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(health.calendarPolicyCaption).toBe(CALENDAR_POLICY_CAPTION)
    expect(health.sourceFailures).toEqual([
      { source: 'jira', status: 'failed', reason: 'timeout' },
    ])
    expect(snapshot(input)).toBe(before)
  })

  it('defaults missing pointer fields and treats non-true fullRefreshComplete as false', () => {
    const health = projectHealth({
      current: { snapshotId: 'snap-b', refreshStatus: 'idle' },
    })
    expect(health.snapshotId).toBe('snap-b')
    expect(health.reviewRevision).toBe(0)
    expect(health.fullRefreshComplete).toBe(false)
    expect(health.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(health.sourceFailures).toEqual([])
  })
})

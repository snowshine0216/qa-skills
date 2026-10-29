import { it, expect } from 'vitest'
import { source, project, range } from './fixtures/boundary.mjs'

it.each(['2026-10-25T23:59:59+0800', '2026-10-28T00:00:00+0800', '2026-10-29T00:00:00+0800'])(
  'proved outside unsupported outcome at %s preserves an in-range winner', created => {
    const [inside, outside] = project([source(), source({ comment: 'outside', created })])
    const result = range([inside, { ...outside, outcome: null }])
    expect(result.components.pass).toBe(1)
    expect(result.details.find(event => event.eventId === outside.eventId).gaps)
      .toEqual(expect.arrayContaining([expect.objectContaining({ code: 'verification-outcome-unsupported' })]))
  })

it.each(['2026-10-26T00:00:00+0800', '2026-10-27T00:00:00+0800', null])(
  'relevant or unknown-clock unsupported outcome at %s blocks only its own issue', created => {
    const [inside, unsupported, independent] = project([source(), source({ comment: 'unsupported', created }), source({ id: '99' })])
    const result = range([inside, { ...unsupported, outcome: null }, independent])
    expect(result.selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
    expect(result.components.pass).toBe(1)
    expect(result.reasons.reduce((sum, group) => sum + group.count, 0)).toBe(1)
    expect(result.days.reduce((sum, day) => sum + day.components.pass, 0)).toBe(1)
  })

it('qualifies the resolved newest owner fact instead of falling back to an older pass', () => {
  const [event] = project([source()])
  const newest = { ...event, outcome: null, observedAt: '2026-11-01T00:00:00Z' }
  for (const events of [[event, newest], [newest, event]]) {
    expect(range(events).selectedIssues).toEqual([])
    const correction = { ownerRecordId: event.recordId, outcome: 'blocked', code: 'not-reproducible' }
    const fixed = range(events.map(value => ({ ...value, effective: correction })))
    expect(fixed.selectedIssues).toHaveLength(1)
    expect(fixed.selectedIssues[0]).toMatchObject({ outcome: 'blocked', code: 'unknown' })
  }
})

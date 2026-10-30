import { it, expect } from 'vitest'
import { source, project, range, orders } from './fixtures/boundary.mjs'

it.each([
  ['after', '2026-10-28T10:00:00+0800'], ['before', '2026-10-25T10:00:00+0800'],
  ['exact-end', '2026-10-27T16:00:00Z'],
])('F1 %s outside raw conflict retains E2 and its own local conflict under all six orders', (_name, created) => {
  for (const observed of ['2026-10-30T00:00:00Z', null]) {
    const events = project([source(), source({ comment: 'e3', created, outcome: 'failed', observed }),
      source({ comment: 'e3', created, outcome: 'failed', observed })])
    // F1 isolates normalized outcome conflict, not F4's original provider comment edit.
    events[2] = { ...events[2], outcome: 'blocked', code: 'unknown' }
    for (const order of orders(events)) {
      const result = range(order)
      expect(result.components.pass).toBe(1)
      expect(result.days.map(day => day.components.pass)).toEqual([0, 1])
      expect(result.gaps).toEqual([])
      const outside = result.details.filter(detail => detail.eventId.endsWith(':e3'))
      expect(outside.map(detail => detail.selection)).toEqual(['outside-range', 'outside-range'])
      expect(outside.every(detail => detail.gaps.length > 0)).toBe(true)
      expect(result.completeTotal).toBeNull()
    }
  }
})

it.each(['inside', 'exact-start', 'undated', 'invalid-clock', 'changed-outside-clocks', 'identity-collision', 'identity-event-mismatch', 'structured-original-id', 'original-site-mismatch'])
('F1 %s remains relevant and qualified, while independent issue99 contributes', variant => {
  const created = variant === 'inside' ? '2026-10-27T10:00:00+0800' : variant === 'exact-start'
    ? '2026-10-25T16:00:00Z' : '2026-10-28T10:00:00+0800'
  const events = project([source(), source({ comment: 'e3', created, outcome: 'failed' }),
    source({ comment: 'e3', created, outcome: 'failed' }), source({ id: '99', comment: 'independent' })])
  events[2] = { ...events[2], outcome: 'blocked', code: 'unknown' }
  if (variant === 'undated') events[1] = { ...events[1], eventTime: null }
  if (variant === 'invalid-clock') events[1] = { ...events[1], eventTime: '2026-02-30T00:00:00Z' }
  if (variant === 'changed-outside-clocks') events[1] = { ...events[1], eventTime: '2026-10-29T02:00:00Z' }
  if (variant === 'identity-collision') events[1] = { ...events[1], gaps: [{ code: 'identity-key-collision' }] }
  if (variant === 'identity-event-mismatch') events[1] = { ...events[1], eventId: 'rtt:alpha.atlassian.net:77:comment:e3' }
  if (variant === 'structured-original-id') events[1] = { ...events[1], original: { ...events[1].original, issue: { ...events[1].original.issue, id: ['42'] } } }
  if (variant === 'original-site-mismatch') events[1] = { ...events[1], original: { ...events[1].original, site: 'elsewhere.atlassian.net' } }
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
    expect(result.components.pass).toBe(1)
    expect(result.gaps.some(gap => gap.issueKey === 'alpha.atlassian.net:42')).toBe(true)
  }
})

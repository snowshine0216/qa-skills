import { it, expect } from 'vitest'
import { source, project, range, orders } from './fixtures/boundary.mjs'

const partial = () => source({ terminal: false, recordId: 'owner', observed: '2026-10-28T00:00:00Z', sourceId: 'partial' })
const complete = () => source({ recordId: 'owner', sourceId: 'complete' })

it.each(['same-clock', 'equivalent-offset', 'acquisition-only-gap', 'physical-ids', 'numeric-comment-id'])('F2 %s refines only same-owner truncated proof under both orders', variant => {
  const old = partial(), newer = complete()
  old.comments.pages = [{ startAt: 0, count: 1 }]
  old.comments.error = { code: 'READ_FAILED', status: 503 }
  if (variant === 'equivalent-offset') old.comments.entries[0].created = '2026-10-27T02:00:00.000Z'
  if (variant === 'acquisition-only-gap') for (const input of [old, newer]) input.history = { status: 'partial', terminalReached: false, entries: [] }
  if (variant === 'physical-ids') { old.physicalRecordIds = ['physical-old']; newer.physicalRecordIds = ['physical-new'] }
  if (variant === 'numeric-comment-id') { old.comments.entries[0].id = 1; newer.comments.entries[0].id = '1' }
  const before = structuredClone([old, newer]), events = project([old, newer])
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.components.pass).toBe(1)
    expect(result.selectedIssues[0]).toMatchObject({ recordId: 'owner', recordIds: ['owner'], eventTime: '2026-10-27T02:00:00.000Z' })
    expect(result.selectedIssues[0].gaps).toEqual([])
    if (variant === 'physical-ids') expect(new Set(result.selectedIssues[0].physicalRecordIds)).toEqual(new Set(['physical-old', 'physical-new']))
    expect(result.selectedIssues[0].proofRefs).toHaveLength(2)
    expect(result.details.find(detail => detail.original.sourceId === 'partial')).toMatchObject({ selection: 'superseded-partial-proof',
      original: { comments: { terminalReached: false, error: { status: 503 } } } })
    expect(result.selectedIssues[0].originals).toEqual(expect.arrayContaining([old, newer]))
    if (variant === 'acquisition-only-gap') expect(result.selectedIssues[0].acquisitionGaps.map(gap => gap.code)).toContain('history-incomplete')
  }
  expect([old, newer]).toEqual(before)
  expect(range([events[0]]).selectedIssues).toEqual([])
  expect(range([events[1]]).components.pass).toBe(1)
})

it.each(['changed-created', 'invalid-created', 'absent-created', 'label-conflict', 'temporal-disagreement',
  'edit', 'tie', 'omitted-prefix', 'omitted-history', 'equal-observation', 'missing-observation',
  'complete-older', 'later-partial', 'changed-raw-fact', 'different-comment', 'date-precision', 'missing-later-observation'])
('F2 %s cannot clear the earlier qualification', variant => {
  const old = partial(), newer = complete()
  const first = old.comments.entries[0]
  if (variant === 'date-precision') first.createdPrecision = 'date'
  if (variant === 'missing-later-observation') newer.observedAt = null
  if (variant === 'changed-created') first.created = '2026-10-26T10:00:00+0800'
  if (variant === 'invalid-created') first.created = '2026-02-30T00:00:00Z'
  if (variant === 'absent-created') delete first.created
  if (variant === 'label-conflict') old.issue.fields.labels.push('ai-verify-failed')
  if (variant === 'temporal-disagreement') old.comments.entries.push({ id: 'later-failure', body: 'ai-verify: failed', created: '2026-10-28T00:00:00Z' })
  if (variant === 'edit') first.updated = '2026-10-28T00:00:00Z'
  if (variant === 'tie') old.comments.entries.push({ ...first, id: 'other-comment' })
  if (variant === 'omitted-prefix') old.comments.entries.push({ id: 'earlier-failure', body: 'ai-verify: failed', created: '2026-10-26T00:00:00Z' })
  if (variant === 'omitted-history') old.history.entries = [{ id: 'conflicting-history', created: '2026-10-28T00:00:00Z',
    items: [{ field: 'labels', fromString: 'ai-verify-failed', toString: 'ai-verify-blocked' }] }]
  if (variant === 'equal-observation') newer.observedAt = old.observedAt
  if (variant === 'missing-observation') old.observedAt = null
  if (variant === 'complete-older') newer.observedAt = '2026-10-27T12:00:00Z'
  if (variant === 'later-partial') { newer.comments.status = 'partial'; newer.comments.terminalReached = false }
  if (variant === 'changed-raw-fact') newer.comments.entries[0].body = 'ai-verify: pass — changed reason'
  if (variant === 'different-comment') newer.comments.entries[0].id = 'other-comment'
  for (const order of orders(project([old, newer]))) {
    const result = range(order)
    expect(result.selectedIssues).toEqual([])
    expect(result.gaps.length).toBeGreaterThan(0)
  }
})

it.each(['issue', 'site', 'owner'])('F2 changed %s never becomes a guessed same-event/owner refinement', variant => {
  const old = partial(), newer = complete()
  if (variant === 'issue') { newer.issue.id = '99'; newer.issue.key = 'QA-99'; newer.issue.self = newer.issue.self.replace('/42', '/99') }
  if (variant === 'site') { newer.site = 'beta.atlassian.net'; newer.issue.key = 'BETA-42'; newer.issue.self = newer.issue.self.replace('alpha.', 'beta.') }
  if (variant === 'owner') newer.recordId = 'new-owner'
  const events = project([old, newer])
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.selectedIssues.some(event => event.eventId === events[0].eventId && event.recordId === 'owner')).toBe(false)
    expect(result.details.find(event => event.original.sourceId === 'partial').gaps.map(gap => gap.code)).toContain('comments-truncated')
  }
})

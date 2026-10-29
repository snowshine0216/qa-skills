import { it, expect } from 'vitest'
import { source, project, range, orders } from './fixtures/boundary.mjs'

const snapshots = () => [
  source({ comment: 'same-comment', sourceId: 'snapshot-pass', observed: '2026-10-28T00:00:00Z' }),
  source({ comment: 'same-comment', sourceId: 'snapshot-blocked', outcome: 'blocked', observed: '2026-10-29T00:00:00Z' }),
]

const withBody = (observation, body, updated) => ({ ...observation, comments: { ...observation.comments,
  entries: [{ ...observation.comments.entries[0], body, ...(updated ? { updated } : {}) }] } })

const qualified = result => {
  expect(result.selectedIssues).toEqual([])
  expect(result.gaps.map(gap => gap.code)).toContain('latest-verification-unproven')
  expect(result.details.every(detail => detail.eventTime === null && detail.selection === 'qualified')).toBe(true)
  expect(result.details.every(detail => detail.gaps.some(gap => gap.code === 'verification-comment-edited'))).toBe(true)
}

it('F4 exact retained same-comment pass to blocked cannot borrow original created without updated', () => {
  const observations = snapshots(), before = structuredClone(observations)
  for (const order of orders(observations)) {
    const events = project(order), result = range(events)
    expect(result.selectedIssues).toEqual([])
    expect(result.components).toEqual({ pass: 0, failed: 0, blocked: 0, notReproducible: 0 })
    expect(events.every(event => event.eventTime === null)).toBe(true)
    expect(events.every(event => event.gaps.some(gap => gap.code === 'verification-comment-edited' && gap.action))).toBe(true)
    expect(events.map(event => event.original)).toEqual(order)
    expect(result.details.every(detail => detail.selection === 'qualified')).toBe(true)
    expect(events.find(event => event.outcome === 'blocked')).toMatchObject({ code: 'unknown', note: '',
      clock: { original: '2026-10-27T10:00:00+0800' } })
  }
  for (const observation of observations) expect(range(project([observation])).selectedIssues).toHaveLength(1)
  expect(observations).toEqual(before)
})

it.each(['absent', 'equal-created', 'later'])('F4 semantic outcome/code/note edits stay untimed with %s updated', updatedKind => {
  const updated = { 'equal-created': '2026-10-27T10:00:00+0800', later: '2026-10-29T00:00:00Z' }[updatedKind]
  const bodies = [
    ['ai-verify: pass', 'ai-verify: blocked'],
    ['ai-verify: blocked env-down — unavailable', 'ai-verify: blocked access-denied — unavailable'],
    ['ai-verify: blocked env-down — old note', 'ai-verify: blocked env-down — changed note'],
    ['ai-verify: blocked unexpected — old', 'ai-verify: blocked unexpected — changed'],
  ]
  for (const [before, after] of bodies) {
    const values = snapshots().map((value, index) => withBody({ ...value,
      issue: { ...value.issue, fields: { labels: [before.includes('pass') && !index ? 'ai-verify-pass' : 'ai-verify-blocked'] } } },
    index ? after : before, updated))
    for (const order of orders(values)) qualified(range(project(order)))
  }
})

it.each(['normal', 'reversed', 'equal', 'missing'])('F4 %s observation ordering never supplies edited verification time', variant => {
  const values = snapshots()
  const times = { normal: ['2026-10-28T00:00:00Z', '2026-10-29T00:00:00Z'],
    reversed: ['2026-10-29T00:00:00Z', '2026-10-28T00:00:00Z'], equal: ['2026-10-29T00:00:00Z', '2026-10-29T00:00:00Z'], missing: [null, null] }
  for (const order of orders(values.map((value, index) => ({ ...value, observedAt: times[variant][index] })))) {
    qualified(range(project(order)))
  }
})

it('F4 same-owner corrections and clear input cannot mask direct original edit proof', () => {
  const raw = snapshots().flatMap(value => project([value]))
  for (const corrected of [false, true]) {
    const events = raw.map(event => ({ ...event, ...(corrected ? { effective: { ownerRecordId: event.recordId,
      outcome: 'failed', code: 'fix-not-working', note: 'owner correction' } } : {}) }))
    const before = structuredClone(events)
    for (const order of orders(events)) {
      const result = range(order)
      qualified(result)
      expect(result.details.map(detail => detail.original)).toEqual(order.map(event => event.original))
      if (corrected) expect(result.details.every(detail => detail.effectiveOutcome === 'failed')).toBe(true)
    }
    expect(events).toEqual(before)
  }
})

it('F4 A to B to A and accumulated originals preserve the known edit in every order', () => {
  const values = [...snapshots(), { ...snapshots()[0], sourceId: 'snapshot-pass-again', observedAt: '2026-10-30T00:00:00Z' }]
  for (const order of orders(values)) qualified(range(project(order)))
  const newest = project([values[2]])[0]
  const accumulated = { ...newest, originals: values, proofRefs: values.flatMap(value => project([value])[0].proofRefs) }
  const result = range([accumulated])
  qualified(result)
  expect(result.details[0].originals).toEqual(values)
  expect(result.details[0].proofRefs).toHaveLength(3)
})

it('F4 old-created edit cannot be proved outside to bypass ambiguity; independent issue99 contributes', () => {
  const edited = snapshots().map(value => ({ ...value, comments: { ...value.comments,
    entries: [{ ...value.comments.entries[0], created: '2026-10-25T10:00:00+0800' }] } }))
  const values = [...edited, source({ comment: 'in-range' }), source({ id: '99', comment: 'independent', outcome: 'blocked' })]
  for (const order of orders(values)) {
    const result = range(project(order))
    expect(result.selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
    expect(result.components).toEqual({ pass: 0, failed: 0, blocked: 1, notReproducible: 0 })
    expect(result.days.map(day => day.components.blocked)).toEqual([0, 1])
    expect(result.reasons.map(reason => [reason.outcome, reason.code, reason.count])).toEqual([['blocked', 'unknown', 1]])
    expect(result.details.filter(detail => detail.eventId.endsWith(':same-comment')).every(detail =>
      detail.eventTime === null && detail.selection === 'qualified')).toBe(true)
    expect(result.completeTotal).toBeNull()
  }
})

it('F4 a genuinely new comment keeps its own time/owner and never receives the old correction', () => {
  const values = snapshots()
  const newer = { ...values[1], comments: { ...values[1].comments, entries: [values[0].comments.entries[0],
    { ...values[1].comments.entries[0], id: 'new-comment', created: '2026-10-27T11:00:00+0800' }] } }
  const events = project([values[0], newer])
  const corrected = events.map((event, index) => index ? event : { ...event,
    effective: { ownerRecordId: event.recordId, outcome: 'failed', code: 'fix-not-working' } })
  for (const order of orders(corrected)) {
    const result = range(order), winner = result.selectedIssues[0]
    expect(winner).toMatchObject({ outcome: 'blocked', eventTime: '2026-10-27T03:00:00.000Z' })
    expect(winner.recordId).not.toBe(events[0].recordId)
    expect(winner.effective).toBeUndefined()
    expect(result.details.find(detail => detail.recordId === events[0].recordId).effectiveOutcome).toBe('failed')
  }
})

import { it, expect } from 'vitest'
import { source, project, range, orders } from './fixtures/boundary.mjs'

it.each(['older', 'newer', 'equal', 'missing', 'same-outcome-code', 'same-outcome-note'])
('F3 distinct owner effects are not ordered by %s source observation', variant => {
  const observations = { older: '2026-10-28T00:00:00Z', newer: '2026-10-31T00:00:00Z', equal: '2026-10-30T00:00:00Z', missing: null }
  const events = project([source({ recordId: 'old-owner' }), source({ recordId: 'new-owner', observed: observations[variant] ??
    (variant === 'missing' ? null : '2026-10-31T00:00:00Z') }), source({ id: '99', comment: 'independent' })])
  events[0] = { ...events[0], physicalRecordIds: ['physical-old'], effective: { ownerRecordId: 'old-owner',
    outcome: variant.startsWith('same-outcome') ? 'pass' : 'blocked',
    ...(variant === 'same-outcome-code' ? { code: 'not-reproducible' } : {}),
    ...(variant === 'same-outcome-note' ? { note: 'owner note' } : {}) } }
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
    expect(result.details.filter(detail => detail.identity.issueId === '42').map(detail => detail.recordId).sort()).toEqual(['new-owner', 'old-owner'])
    expect(result.gaps.length).toBeGreaterThan(0)
    expect(result.details.find(detail => detail.recordId === 'old-owner').effectiveOutcome).toBe(events[0].effective.outcome)
  }
})

it.each(['raw', 'corrected'])('F3 equivalent %s owner facts combine once, retaining all original owners and physical IDs', variant => {
  const events = project([source({ recordId: 'owner-a' }), source({ recordId: 'owner-b', observed: '2026-10-31T00:00:00Z' })])
    .map((event, index) => ({ ...event, physicalRecordIds: ['physical-' + index], ...(variant === 'corrected'
      ? { effective: { ownerRecordId: event.recordId, outcome: 'blocked', code: 'env-down', note: 'same answer' } } : {}) }))
  for (const order of orders(events)) {
    const result = range(order), winner = result.selectedIssues[0]
    expect(result.selectedIssues).toHaveLength(1)
    expect(winner.recordId).toBeNull()
    expect(new Set(winner.recordIds)).toEqual(new Set(['owner-a', 'owner-b']))
    expect(new Set(winner.physicalRecordIds)).toEqual(new Set(['physical-0', 'physical-1']))
    expect(winner.ownership.state).toBe('multiple-original-records')
    expect(result.components[variant === 'raw' ? 'pass' : 'blocked']).toBe(1)
    expect(winner.proofRefs).toHaveLength(2)
  }
})

it('F3 same-owner source revisions still use observation order, without inferring a correction clear', () => {
  const events = project([source({ recordId: 'owner', outcome: 'failed', observed: '2026-10-28T00:00:00Z' }),
    source({ recordId: 'owner', outcome: 'failed', observed: '2026-10-30T00:00:00Z' })])
  // Trusted normalized revision: the original provider comment body did not change (F4).
  events[1] = { ...events[1], outcome: 'blocked', code: 'unknown' }
  for (const order of orders(events)) expect(range(order).components.blocked).toBe(1)
  const sameRaw = project([source({ recordId: 'owner', observed: '2026-10-28T00:00:00Z' }), source({ recordId: 'owner' })])
  sameRaw[0] = { ...sameRaw[0], effective: { ownerRecordId: 'owner', outcome: 'blocked', code: 'env-down' } }
  for (const order of orders(sameRaw)) expect(range(order).selectedIssues).toEqual([])
})

it('F3 wrong-owner correction is rejected; unknown owners are never merged on a null sentinel', () => {
  const events = project([source({ recordId: 'a' }), source({ recordId: 'b' })])
  const wrong = { ...events[0], effective: { ownerRecordId: 'b', outcome: 'blocked' } }
  expect(range([wrong, events[1]]).selectedIssues).toEqual([])
  for (const recordId of [null, undefined, '']) {
    const unknown = events.map(event => ({ ...event, recordId }))
    for (const order of orders(unknown)) expect(range(order).selectedIssues).toEqual([])
  }
})

it('F1/F3 proved-outside owner disagreement stays outside without removing its corrections or conflict', () => {
  const events = project([source(), source({ comment: 'e3', day: '28', recordId: 'outside-a' }),
    source({ comment: 'e3', day: '28', recordId: 'outside-b', observed: '2026-10-31T00:00:00Z' })])
  events[1] = { ...events[1], effective: { ownerRecordId: 'outside-a', outcome: 'blocked' } }
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.components.pass).toBe(1)
    const outside = result.details.filter(detail => detail.eventId.endsWith(':e3'))
    expect(outside.every(detail => detail.selection === 'outside-range')).toBe(true)
    expect(outside.every(detail => detail.gaps.length > 0)).toBe(true)
    expect(outside.find(detail => detail.recordId === 'outside-a').effectiveOutcome).toBe('blocked')
  }
})

it('F1/F3 outside same-owner correction-state ambiguity stays inspectable without blocking E2', () => {
  const events = project([source(), source({ comment: 'e3', day: '28', recordId: 'outside-owner', observed: '2026-10-29T00:00:00Z' }),
    source({ comment: 'e3', day: '28', recordId: 'outside-owner' })])
  events[1] = { ...events[1], effective: { ownerRecordId: 'outside-owner', outcome: 'blocked' } }
  for (const order of orders(events)) {
    const result = range(order)
    expect(result.components.pass).toBe(1)
    expect(result.details.filter(detail => detail.eventId.endsWith(':e3')).every(detail =>
      detail.selection === 'outside-range' && detail.gaps.some(gap => gap.code === 'owner-correction-state-ambiguous'))).toBe(true)
  }
})

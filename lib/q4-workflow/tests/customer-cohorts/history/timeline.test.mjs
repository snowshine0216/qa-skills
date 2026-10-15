import { expect, test } from 'vitest'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { issue, snapshot, event, q3Cutoff } from '../fixtures/history.mjs'

test('unmapped post-cutoff status cannot rewrite a previously evidenced cutoff clock', () => {
  const base = issue(), events = [...base.history.pages[0].events,
    event('future-status', '2026-11-01T00:00:00+08:00', { statusId: 'future-unmapped', resolution: null })]
  const result = projectCustomerCohorts(snapshot([{ ...base, history: { ...base.history, total: 4,
    pages: [{ startAt: 0, total: 4, events }] } }]), { Q3: q3Cutoff })
  expect(result.quarters.Q3).toMatchObject({ fixed: 1, sample: 1, median: 62 })
})

test('conflicting simultaneous transitions and malformed events cannot select a favorable latest clock', () => {
  const base = issue(), events = [event('simultaneous-done', '2026-09-01T00:00:00+08:00', { statusId: 'done', resolution: 'Fixed' }),
    event('simultaneous-open', '2026-09-01T00:00:00+08:00', { statusId: 'open', resolution: null })]
  const result = projectCustomerCohorts(snapshot([{ ...base, history: { ...base.history, total: 2,
    pages: [{ startAt: 0, total: 2, events }] } }])).quarters.Q3
  expect(result).toMatchObject({ sample: 0, unknownState: 1, fixedProportion: null })
})

test('missing qualification field, non-overlapping assignment/customer intervals and current fields supply no invented eligibility', () => {
  const base = issue()
  const disjoint = { ...base, assignee: 'xuyin_mstr', history: { ...base.history,
    initial: { ...base.history.initial, fields: { ...base.history.initial.fields, affectedCustomers: [], assignee: 'xuyin_mstr' } },
    total: 1, pages: [{ startAt: 0, total: 1, events: [event('disjoint', '2026-08-01T00:00:00+08:00',
      { affectedCustomers: ['synthetic-customer'], assignee: 'other' })] }] } }
  expect(projectCustomerCohorts(snapshot([disjoint])).quarters.Q3.eligible).toBe(0)
  const absent = { ...base, history: { ...base.history, initial: { ...base.history.initial,
    fields: { statusId: 'open' } }, total: 0, pages: [{ startAt: 0, total: 0, events: [] }] } }
  expect(projectCustomerCohorts(snapshot([absent])).quarters.Q3).toMatchObject({ eligible: 0, unknownMembership: 1 })
})

test('pre-quarter cutoffs and malformed collections are rejected as contract input errors', () => {
  expect(() => projectCustomerCohorts(snapshot(), { Q3: '2026-06-30T00:00:00+08:00' })).toThrow('INVALID_CONTRACT')
  expect(() => projectCustomerCohorts({ ...snapshot(), inventory: { keys: 'not-a-list' } })).toThrow('INVALID_CONTRACT')
  const payload = snapshot(); payload.issues[0].history.pages = 'not-pages'
  expect(() => projectCustomerCohorts(payload)).toThrow('INVALID_CONTRACT')
})

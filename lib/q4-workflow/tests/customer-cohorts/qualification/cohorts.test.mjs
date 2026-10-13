import { expect, test } from 'vitest'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { snapshot, issue, event, initialFields, q3Cutoff, q4Cutoff } from '../fixtures/history.mjs'

const project = supplied => projectCustomerCohorts(supplied, { Q3: q3Cutoff, Q4: q4Cutoff })
const withHistory = (created, fields, events) => issue({ created,
  history: { ...issue().history, initial: { at: created, fields }, total: events.length,
    pages: [{ startAt: 0, total: events.length, events }] } })

test('first simultaneous historical overlap supplies severity/product, and later changes retain membership', () => {
  const record = withHistory('2026-07-01T00:00:00+08:00', { ...initialFields(), assignee: 'other', product: 'Authoring' }, [
    event('assignment', '2026-07-10T00:00:00+08:00', { assignee: 'xuyin_mstr' }),
    event('qualifying', '2026-07-20T00:00:00+08:00', { product: 'Library', severity: 'P1', scheduled: true }),
    event('later', '2026-08-01T00:00:00+08:00', { assignee: 'other', severity: 'P3', product: 'Authoring' })])
  expect(project(snapshot([record])).quarters.Q3.issues[0]).toMatchObject({ membership: {
    state: 'eligible', at: '2026-07-20T00:00:00+08:00', severity: 'P1', product: 'Library', scheduled: true },
    laterChanges: [{ at: '2026-08-01T00:00:00+08:00' }] })
})

test('September creation first personally assigned in October is Q4 carryover only', () => {
  const record = withHistory('2026-09-15T00:00:00+08:00', { ...initialFields(), assignee: 'other' }, [
    event('assignment', '2026-10-05T00:00:00+08:00', { assignee: 'xuyin_mstr' })])
  const result = project(snapshot([record]))
  expect(result.quarters.Q3.eligible).toBe(0)
  expect(result.quarters.Q4.eligible).toBe(0)
  expect(result.quarters.Q4.carryover).toMatchObject({ eligible: 1, keys: ['BCIN-1'] })
})

test.each([
  ['2026-06-30T23:59:59+08:00', 0, 0], ['2026-07-01T00:00:00+08:00', 1, 0],
  ['2026-09-30T23:59:59+08:00', 1, 0], ['2026-10-01T00:00:00+08:00', 0, 1],
  ['2027-01-01T00:00:00+08:00', 0, 0]
])('half-open Shanghai creation boundary %s', (created, q3, q4) => {
  const result = project(snapshot([withHistory(created, initialFields(), [])]))
  expect(result.quarters.Q3.eligible).toBe(q3)
  expect(result.quarters.Q4.eligible).toBe(q4)
})

test.each([
  ['different project', record => ({ ...record, project: 'OTHER' }), 'ineligible'],
  ['non-defect', record => ({ ...record, history: { ...record.history,
    initial: { ...record.history.initial, fields: { ...initialFields(), issueType: 'Task' } }, total: 0,
    pages: [{ startAt: 0, total: 0, events: [] }] } }), 'ineligible'],
  ['missing original fields', record => ({ ...record, history: { ...record.history, initial: undefined } }), 'unknown'],
  ['mapping unknown', record => ({ ...record, history: { ...record.history,
    initial: { ...record.history.initial, fields: { ...initialFields(), product: 'Unknown' } } } }), 'unknown']
])('%s cannot supply unsupported creation-quarter eligibility', (_name, change, expected) => {
  const result = project(snapshot([change(issue())])).quarters.Q3
  expect(result.eligible).toBe(0)
  expect(result.issues[0].membership.state).toBe(expected)
  if (expected === 'unknown') expect(result).toMatchObject({ unknownMembership: 1, fixedProportion: null })
})

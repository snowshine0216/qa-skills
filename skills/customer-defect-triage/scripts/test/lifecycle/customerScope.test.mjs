import { expect, it } from 'vitest'
import { isOpenCustomerScope } from '../../lib/lifecycle/customerScope.mjs'

const customer = { project: { key: 'BCVE' }, issueType: 'Defect', affectedCustomers: 'Acme',
  status: { statusCategory: { key: 'new' } } }

it('admits open customer scope regardless of scheduling, assignment, labels, or processing', () => {
  expect(isOpenCustomerScope({ ...customer, currentAssignee: { accountId: 'qe' },
    processedBy: [{ accountId: 'qe' }], inTriage: false, eligible: false, labels: ['yaoli_Q3'] })).toBe(true)
  expect(isOpenCustomerScope({ ...customer, project: 'BI', issueType: 'Story' })).toBe(true)
})

it.each([
  { project: 'OTHER' }, { issueType: 'Task' }, { affectedCustomers: '' }, { movedOutOfScope: true },
  { status: { statusCategory: { key: 'done' } } }, { scopeAssessment: { verdict: 'out-of-scope' } },
  { scopeAssessment: { verdict: 'needs-scope-review' } },
])('rejects issues outside open customer scope: %j', change => {
  expect(isOpenCustomerScope({ ...customer, ...change })).toBe(false)
})

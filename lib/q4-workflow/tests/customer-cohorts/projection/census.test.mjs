import { expect, test } from 'vitest'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { snapshot, issue, initialFields, q3Cutoff } from '../fixtures/history.mjs'

test('multiple fixes, works and attempts still supply one Jira issue while contradictory history is retained unknown', () => {
  const a = issue({ works: [{ id: 'work-1', attempts: ['a', 'b'], fixes: ['root-1', 'root-2'] }] })
  const b = issue({ works: [{ id: 'work-2', attempts: ['c'] }] })
  const same = projectCustomerCohorts(snapshot([a, b]), { Q3: q3Cutoff }).quarters.Q3
  expect(same).toMatchObject({ eligible: 1, fixed: 1, sample: 1, fixedProportion: 1 })
  expect(same.issues[0].works).toHaveLength(2)
  const conflict = projectCustomerCohorts(snapshot([a, { ...b, created: '2026-08-01T00:00:00+08:00' }]),
    { Q3: q3Cutoff }).quarters.Q3
  expect(conflict).toMatchObject({ eligible: 0, sample: 0, unknownMembership: 1, sourceConflicts: ['BCIN-1'], fixedProportion: null })
})

test('incomplete independent inventory retains missing keys and withholds a full-cohort rate', () => {
  const supplied = snapshot(); supplied.inventory.keys = ['BCIN-1', 'BCIN-2']; supplied.inventory.total = 2
  expect(projectCustomerCohorts(supplied).quarters.Q3).toMatchObject({ eligible: 1, fixed: 1,
    unknownMembership: 1, fixedProportion: null, inventoryComplete: false })
  supplied.inventory.status = 'partial'; supplied.inventory.keys = ['BCIN-1']; supplied.inventory.total = 1
  expect(projectCustomerCohorts(supplied).quarters.Q3.fixedProportion).toBeNull()
  expect(projectCustomerCohorts(snapshot([])).quarters.Q3).toMatchObject({ eligible: 0, sample: 0,
    median: null, p75: null, fixedProportion: null })
})

test('invalid cutoff and prototype-shaped input produce contract errors at the public projection boundary', () => {
  expect(() => projectCustomerCohorts(snapshot(), { Q3: 'not-an-instant' })).toThrow('INVALID_CONTRACT')
  expect(() => projectCustomerCohorts({ ...snapshot(), issues: [null] })).toThrow('INVALID_CONTRACT')
})

test('all severity and scheduling stay eligible with separate first-qualification mix', () => {
  const records = ['P1', 'P2', 'P3'].map((severity, index) => {
    const record = issue({ key: 'BCIN-' + (index + 1) })
    return { ...record, history: { ...record.history, initial: { ...record.history.initial,
      fields: { ...initialFields(), severity, scheduled: index === 0 } } } }
  })
  expect(projectCustomerCohorts(snapshot(records)).quarters.Q3).toMatchObject({ eligible: 3,
    mix: [{ product: 'Library', severity: 'P1', count: 1 }, { product: 'Library', severity: 'P2', count: 1 },
      { product: 'Library', severity: 'P3', count: 1 }] })
})

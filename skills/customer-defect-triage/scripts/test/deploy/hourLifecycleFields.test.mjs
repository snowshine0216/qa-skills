import { expect, it } from 'vitest'
import { fixture, bundle, fields, change, snapshot, ENTRY } from './hourLifecycle.fixtures.mjs'

it.each([
  ['customers', { field: 'Affected Customers', fieldId: fields.affectedCustomers.fieldId, fromString: '', toString: 'Acme' }, {}],
  ['labels', { field: 'labels', fromString: 'yaoli_Q3', toString: '' }, {}],
  ['escalation', { field: 'Executive Escalation', fieldId: fields.executiveEscalation.fieldId, fromString: 'No', toString: 'Yes' },
    { [fields.release.fieldId]: { name: '2026' }, [fields.executiveEscalation.fieldId]: { value: 'Yes' } }],
  ['issue type', { field: 'issuetype', fromString: 'Task', toString: 'Defect' }, {}],
])('reconstructs a real %s membership entry without using Jira updated as progress', async (name, item, overrides) => {
  const source = bundle('BCVE-1', overrides)
  change(source, ENTRY, [item], {})
  const h = await fixture([source])
  const result = await h.refresh()
  expect(result.projection.rows[0]).toMatchObject({ inTriage: true, enteredAt: ENTRY, lastMeaningfulProgressAt: ENTRY })
  const stale = (await snapshot(h, result)).noProgress.rows.map(row => row.issueKey)
  expect(stale).toEqual(['labels', 'escalation'].includes(name) ? ['BCVE-1'] : [])
})

it('matches a Jira project transition to the observed project by stable ID, keeping BI admission and scope', async () => {
  const source = bundle('BI-1', { project: { key: 'BI', name: 'Business Intelligence', id: '100' } })
  change(source, ENTRY, [{ field: 'project', from: '99', fromString: 'Others', to: '100', toString: 'Business Intelligence' }], {})
  const h = await fixture([source])
  const result = await h.refresh()
  expect(result.projection.rows[0]).toMatchObject({ inTriage: true, enteredAt: ENTRY, lastMeaningfulProgressAt: ENTRY })
})

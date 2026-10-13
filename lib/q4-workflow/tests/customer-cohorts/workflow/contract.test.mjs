import { expect, test } from 'vitest'
import { importCustomerCohorts } from '../../../customer-cohorts/workflow/import.mjs'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { supplied, fixture } from '../fixtures/supplied.mjs'
import { snapshot } from '../fixtures/history.mjs'

test('prototype-owned historical facts and unsafe JSON object keys are rejected before persistence', async () => {
  const f = fixture()
  try {
    const payload = snapshot(), inherited = Object.create(payload)
    expect(() => projectCustomerCohorts(inherited)).toThrow('INVALID_CONTRACT')
    const unsafe = supplied()
    unsafe.bundle.snapshot.issues[0].history.initial.fields = JSON.parse('{"__proto__":{"assignee":"xuyin_mstr"}}')
    expect(await importCustomerCohorts(unsafe, { store: f.store })).toMatchObject({ exitCode: 1, save: { verified: false } })
    expect(await f.store.read('cohort-frozen')).toBeNull()
  } finally { f.cleanup() }
})

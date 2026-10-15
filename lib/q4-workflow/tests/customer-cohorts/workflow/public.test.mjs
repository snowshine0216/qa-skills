import { expect, test } from 'vitest'
import { importCustomerCohorts } from '../../../customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../customer-cohorts/workflow/read.mjs'
import { fixture, supplied } from '../fixtures/supplied.mjs'
import { q3Cutoff, q4Cutoff } from '../fixtures/history.mjs'

test('explicit frozen import is read back pending and exposes latest Fixed closure for one Jira issue', async () => {
  const f = fixture()
  try {
    const input = supplied(), original = structuredClone(input)
    const saved = await importCustomerCohorts(input, { store: f.store })
    expect(saved).toMatchObject({ exitCode: 0, status: 'imported', save: { verified: true } })
    const read = await readCustomerCohorts('cohort-frozen', { store: f.store, cutoffs: { Q3: q3Cutoff, Q4: q4Cutoff } })
    expect(read).toMatchObject({ exitCode: 0, review: { state: 'pending' }, projection: {
      metric: 'Jira Fixed closure time (customer-resolution proxy)',
      quarters: { Q3: { eligible: 1, fixed: 1, sample: 1, median: 62, p75: 62 } } } })
    expect(read.projection.quarters.Q3.issues[0]).toMatchObject({ key: 'BCIN-1',
      clock: { state: 'measured', days: 62, at: '2026-09-01T00:00:00+08:00' } })
    expect(input).toEqual(original)
  } finally { f.cleanup() }
})

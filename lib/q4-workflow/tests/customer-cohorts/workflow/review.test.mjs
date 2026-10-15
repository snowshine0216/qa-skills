import { expect, test } from 'vitest'
import { importCustomerCohorts } from '../../../customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../customer-cohorts/workflow/read.mjs'
import { reviewCustomerCohorts } from '../../../customer-cohorts/workflow/review.mjs'
import { correctCustomerCohorts } from '../../../customer-cohorts/workflow/correction.mjs'
import { fixture, supplied, reviewRequest } from '../fixtures/supplied.mjs'
import { snapshot } from '../fixtures/history.mjs'

test('exact reviewed revision survives fresh store read, correction is pending and old bytes stay historical', async () => {
  const f = fixture()
  try {
    await importCustomerCohorts(supplied(), { store: f.store })
    const read = await readCustomerCohorts('cohort-frozen', { store: f.store })
    expect(await reviewCustomerCohorts(reviewRequest(read, { digest: 'a'.repeat(64) }), { store: f.store }))
      .toMatchObject({ exitCode: 1 })
    expect(await reviewCustomerCohorts(reviewRequest(read), { store: f.store })).toMatchObject({ exitCode: 0, review: { state: 'accepted' } })
    const accepted = await readCustomerCohorts('cohort-frozen', { store: f.store })
    const changed = snapshot(); changed.issues[0].history.pages[0].events.at(-1).changes.resolution = 'Duplicate'
    const request = { apiVersion: 'q4-workflow/v1', id: accepted.id, sourceKey: 'cohorts:correction-v2',
      actor: 'fixture-steward', source: 'jira-frozen', reason: 'Supplied authoritative correction',
      actualAt: '2026-09-01T00:00:00+08:00', recordedAt: '2027-02-03T10:00:00+08:00',
      expectedRevision: accepted.headRevisionId, revisionId: accepted.resultRevisionId, digest: accepted.digest,
      changes: { issues: changed.issues } }
    const result = await correctCustomerCohorts(request, { store: f.store })
    expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
    const current = await readCustomerCohorts(accepted.id, { store: f.store })
    expect(current.projection.quarters.Q3).toMatchObject({ fixed: 0, dispositions: { Duplicate: 1 } })
    expect(current.reviewHistory[0].staleForCurrent).toBe(true)
    const historical = await readCustomerCohorts(accepted.id, { store: f.store, revision: accepted.resultRevisionId })
    expect(historical.digest).toBe(read.digest)
    expect(historical.projection.quarters.Q3.fixed).toBe(1)
    expect(await correctCustomerCohorts(request, { store: f.store })).toMatchObject({ exitCode: 0, save: { replay: true } })
    expect(await reviewCustomerCohorts(reviewRequest(read, { sourceKey: 'cohorts:stale-review' }), { store: f.store }))
      .toMatchObject({ exitCode: 1, error: 'STALE_REVISION' })
  } finally { f.cleanup() }
})

test('replay, changed source conflict, missing dependency and denied persistence retain honest recovery', async () => {
  const f = fixture()
  try {
    const request = supplied()
    expect(await importCustomerCohorts(request)).toMatchObject({ exitCode: 2, save: { verified: false } })
    await importCustomerCohorts(request, { store: f.store })
    expect(await importCustomerCohorts(request, { store: f.store })).toMatchObject({ exitCode: 0, status: 'replay' })
    const changed = snapshot(); changed.issues[0].history.pages[0].events.at(-1).changes.resolution = 'Duplicate'
    expect(await importCustomerCohorts(supplied(changed), { store: f.store })).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
    expect(await importCustomerCohorts(supplied(snapshot(), 'cohorts:another'), { store: {
      read: async () => { throw Object.assign(new Error('Synthetic denied'), { code: 'EACCES' }) }, append: async () => null } }))
      .toMatchObject({ exitCode: 3, error: 'STORE_DENIED', save: { verified: false } })
    expect((await readCustomerCohorts('cohort-frozen', { store: f.store })).projection.quarters.Q3.fixed).toBe(1)
  } finally { f.cleanup() }
})

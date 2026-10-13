import { expect, test } from 'vitest'
import { digestValue } from '../../../evidence/codec.mjs'
import { importCustomerCohorts } from '../../../customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../customer-cohorts/workflow/read.mjs'
import { reviewCustomerCohorts } from '../../../customer-cohorts/workflow/review.mjs'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { fixture, supplied, reviewRequest } from '../fixtures/supplied.mjs'
import { issue, snapshot, event, initialFields, q3Cutoff, q4Cutoff } from '../fixtures/history.mjs'

function paired() {
  const q4 = issue({ key: 'BCIN-2', created: '2026-10-01T00:00:00+08:00', history: {
    ...issue().history, initial: { at: '2026-10-01T00:00:00+08:00', fields: initialFields() }, total: 1,
    pages: [{ startAt: 0, total: 1, events: [event('done-q4', '2026-10-31T00:00:00+08:00', { statusId: 'done', resolution: 'Fixed' })] }] } })
  const result = snapshot([issue(), q4]), census = projectCustomerCohorts(result).quarters
  result.sources = [...result.sources, { sourceId: 'comparability-human', kind: 'comparability-review',
    authoritative: true, status: 'complete', coverage: 'Consistent scope and severity/product mix on frozen cohorts' }]
  result.comparability = { sourceId: 'comparability-human', scopeConsistent: true,
    sourceRulesDigest: digestValue(result.sourceRules), mappingDigest: digestValue(result.mapping),
    mix: { acceptable: true, reason: 'Both quarters have the same P2 Library population stratum',
      Q3: digestValue(census.Q3.mix), Q4: digestValue(census.Q4.mix) },
    cutoffs: { Q3: q3Cutoff, Q4: q4Cutoff } }
  return result
}

test('10% observational judgment needs exact review and source-bound comparable mature cohorts', async () => {
  const f = fixture()
  try {
    await importCustomerCohorts(supplied(paired()), { store: f.store })
    const pending = await readCustomerCohorts('cohort-frozen', { store: f.store })
    expect(pending.projection.comparison).toMatchObject({ status: 'withheld', percent: null })
    await reviewCustomerCohorts(reviewRequest(pending), { store: f.store })
    const accepted = await readCustomerCohorts('cohort-frozen', { store: f.store })
    expect(accepted.projection.comparison).toMatchObject({ status: 'observed', targetMet: true,
      thresholdPercent: 10, percent: 51.61290322580645, maturity: 'mature' })
    const unequal = await readCustomerCohorts('cohort-frozen', { store: f.store,
      cutoffs: { Q3: q3Cutoff, Q4: '2026-12-01T00:00:00+08:00' } })
    expect(unequal.projection.comparison).toMatchObject({ status: 'withheld', percent: null })
  } finally { f.cleanup() }
})

test('biased mix, incomplete census, changed rules and unusable baseline withhold judgment', () => {
  for (const changed of [
    value => ({ ...value, comparability: { ...value.comparability, mix: { ...value.comparability.mix, acceptable: false } } }),
    value => ({ ...value, inventory: { ...value.inventory, status: 'partial' } }),
    value => ({ ...value, sourceRules: { ...value.sourceRules, version: '2' } }),
    value => ({ ...value, issues: value.issues.map(record => record.key === 'BCIN-1' ? { ...record,
      history: { ...record.history, pages: [{ ...record.history.pages[0], events: record.history.pages[0].events.slice(0, 2) }], total: 2 } } : record) })
  ]) {
    const value = changed(paired()), digest = digestValue(value)
    const reviewed = { digest, resultRevisionId: 'fixture-revision', integrity: { valid: true },
      review: { state: 'accepted', digest, revisionId: 'fixture-revision', reviewer: 'fixture-reviewer',
        reviewedAt: '2027-02-02T00:00:00+08:00' } }
    const comparison = projectCustomerCohorts(value, {}, reviewed).comparison
    expect(comparison).toMatchObject({ status: 'withheld', percent: null })
    expect(comparison.reasons).not.toContain('Exact-revision review required')
  }
})

test('equal elapsed interim maturity remains provisional and quarter-end is not mature follow-up', () => {
  const result = projectCustomerCohorts(paired(), { Q3: '2026-08-31T00:00:00+08:00', Q4: '2026-12-01T00:00:00+08:00' })
  expect(result.quarters.Q3.maturity).toBe('provisional')
  expect(result.quarters.Q4.maturity).toBe('provisional')
  expect(result.comparison.maturity).toBe('provisional')
  expect(result.comparison.percent).toBeNull()
})

test('zero Q3 baseline supplies no percentage despite valid review, and equal interim evidence stays provisional', async () => {
  const f = fixture()
  try {
    const value = paired(), base = value.issues[0]
    base.history = { ...base.history, total: 1, pages: [{ startAt: 0, total: 1,
      events: [event('zero-done', base.created, { statusId: 'done', resolution: 'Fixed' })] }] }
    await importCustomerCohorts(supplied(value), { store: f.store })
    const pending = await readCustomerCohorts('cohort-frozen', { store: f.store })
    await reviewCustomerCohorts(reviewRequest(pending), { store: f.store })
    const result = await readCustomerCohorts('cohort-frozen', { store: f.store })
    expect(result.projection.quarters.Q3.median).toBe(0)
    expect(result.projection.comparison).toMatchObject({ status: 'withheld', percent: null, targetMet: null })
    expect(result.projection.comparison.reasons).toContain('No positive usable Q3 baseline')
  } finally { f.cleanup() }
})

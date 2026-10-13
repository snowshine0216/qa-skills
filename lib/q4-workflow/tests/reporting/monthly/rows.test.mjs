import { test, expect } from 'vitest'
import { runMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { fixture, request } from './fixtures/workflow.mjs'
import { importGoalEvidence, readGoalEvidence, reviewGoalEvidence } from '../../../goals/api.mjs'
import { snapshot, request as importRequest, known } from '../../goals/fixtures/inventory.mjs'

test('reviewed imported baseline/trend and actual milestone retain their source while late review earns no as-of credit', async () => {
  const f = await fixture()
  try {
    const payload = snapshot()
    payload.inventoryId = 'goals-monthly-input'
    payload.goals[0].records = [{ id: 'customer-monthly-import', type: 'customer', version: '1', state: 'reviewed',
      asOf: '2026-10-15T10:00:00+08:00', sourceIds: ['register'], evidence: [], limitations: ['Imported, no live acquisition'],
      metadata: { scorecard: { baseline: known(100), current: known(90),
        trends: [{ month: 'October', value: known(90), asOf: '2026-10-15T10:00:00+08:00' }],
        milestones: [{ id: 'release-freeze', actualAt: '2026-10-15T09:00:00+08:00', target: 'fixture-release', evidence: known('owner snapshot') }] } } }]
    const imported = await importGoalEvidence({ ...importRequest(payload), append: { ...importRequest(payload).append,
      sourceKey: 'fixture:monthly-import' } }, { store: f.store })
    expect(imported.exitCode).toBe(0)
    const current = await readGoalEvidence({ id: payload.inventoryId }, { store: f.store })
    const review = await reviewGoalEvidence({ id: current.id, expectedRevision: current.headRevisionId,
      revisionId: current.resultRevisionId, digest: current.digest, sourceKey: 'fixture:monthly-source-review',
      reviewer: 'fixture-steward', action: 'accept', reviewedAt: '2026-10-15T10:05:00+08:00' }, { store: f.store })
    expect(review.exitCode).toBe(0)
    const ref = { id: review.id, revisionId: review.headRevisionId, digest: review.save.digest }
    const prepared = await runMonthlyScorecard({ ...request(ref), id: 'monthly-imported', sourceKey: 'fixture:imported-scorecard' }, { store: f.store })
    expect(prepared.exitCode).toBe(0)
    expect(prepared.snapshot.projection.monthly.rows[0].baseline).toMatchObject({ state: 'known', value: 100 })
    expect(prepared.snapshot.projection.monthly.rows[0].targetBasis.value).toContain('10%')
    expect(prepared.snapshot.projection.monthly.trends[0].declarations[0]).toMatchObject({ value: { state: 'known', value: 90 }, sourceIds: ['register'] })
    expect(prepared.snapshot.projection.monthly.milestones.declarations[0]).toMatchObject({ actualAt: '2026-10-15T09:00:00+08:00', target: 'fixture-release' })
    expect(prepared.snapshot.projection.monthly.customerComparison.state).toBe('withheld')
    const late = await runMonthlyScorecard({ ...request(ref), id: 'monthly-before-review', sourceKey: 'fixture:before-source-review',
      asOf: '2026-10-15T10:00:00+08:00' }, { store: f.store })
    expect(late.snapshot.projection.inventoryReviewAtCutoff.state).toBe('unknown')
    expect(late.snapshot.projection.bindings[0].review.reviewedAt).toBe('2026-10-15T10:05:00+08:00')
    expect(late.snapshot.projection.monthly.rows[0].current.state).toBe('unknown')
  } finally { f.cleanup() }
})

test('a reviewed imported measure displays its numeric current declaration beside explicit numerator/denominator/sample', async () => {
  const f = await fixture()
  try {
    const payload = snapshot(); payload.inventoryId = 'goals-monthly-measure'
    payload.goals[0].metrics = [{ id: 'fixed-share', name: 'Fixed proportion', definition: 'Source-declared Fixed / eligible keys',
      version: 'fixture-v1', unitRule: 'distinct Jira issue keys', populationId: payload.goals[0].population.id,
      cutoff: '2026-10-15T10:00:00+08:00', timezone: 'Asia/Shanghai', sourceIds: ['register'], numerator: known(1),
      denominator: known(2), sample: known(1), declaredRatio: known(0.5), maturity: { state: 'provisional' },
      comparability: { state: 'unknown' }, review: { state: 'accepted' }, limitations: [], evidence: [], claims: [] }]
    const input = importRequest(payload)
    await importGoalEvidence({ ...input, append: { ...input.append, sourceKey: 'fixture:monthly-measure' } }, { store: f.store })
    const inventory = await readGoalEvidence({ id: payload.inventoryId }, { store: f.store })
    const accepted = await reviewGoalEvidence({ id: inventory.id, expectedRevision: inventory.headRevisionId,
      revisionId: inventory.resultRevisionId, digest: inventory.digest, sourceKey: 'fixture:monthly-measure-review',
      reviewer: 'fixture-steward', action: 'accept', reviewedAt: '2026-10-15T10:05:00+08:00' }, { store: f.store })
    const result = await runMonthlyScorecard({ ...request({ id: accepted.id, revisionId: accepted.headRevisionId, digest: accepted.save.digest }),
      id: 'monthly-measure', sourceKey: 'fixture:monthly-measure-report' }, { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.projection.monthly.factRows[0]).toContain('source-declared:0.5')
    expect(result.snapshot.projection.monthly.rows[0]).toMatchObject({ numerator: { value: 1 }, denominator: { value: 2 }, sample: { value: 1 } })
    expect(result.snapshot.projection.monthly.customerComparison.state).toBe('withheld')
  } finally { f.cleanup() }
})

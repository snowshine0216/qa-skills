import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
import { hasConfirmedProof } from '../../../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
import { readReviewedEvidence, reviewExactRevision } from '../../../review/workflow.mjs'
import { importCustomerCohorts } from '../../../customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../customer-cohorts/workflow/read.mjs'
import { correctCustomerCohorts } from '../../../customer-cohorts/workflow/correction.mjs'
import { fixture, supplied, reviewRequest } from '../fixtures/supplied.mjs'
import { snapshot } from '../fixtures/history.mjs'
import { digestBytes } from '../../../evidence/codec.mjs'

test('actual sourced investigation and exact-build-ready to reviewed confirmed clocks retain their different units', async () => {
  const f = fixture(), target = { artifact: 'build-1', environment: 'Library-fixture', configuration: 'config-1' }
  try {
    const input = { apiVersion: 'q4-workflow/v1', permitted: true, sourceKey: 'fc:frozen', actor: 'fixture-operator',
      workId: 'work-fc-clock', taskKind: 'customer-defect', jiraKey: 'BCIN-1', symptom: 'Prompt fails',
      expectedBehavior: 'Prompt succeeds', scope: 'Original symptom', target,
      checks: [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true,
        oracle: 'Prompt succeeds', applicabilitySource: 'Supplied original scope' }] }
    await runFixConfirmation(input, { store: f.store, clock: () => '2026-09-03T00:00:00+08:00',
      executor: async () => ({ status: 'pass', observed: 'Prompt succeeds', target,
        evidence: [{ content: 'Synthetic pass', sha256: digestBytes('Synthetic pass'), sanitized: true, target }] }) })
    const fc = await readReviewedEvidence(input.workId, { store: f.store, confirmationPolicy: hasConfirmedProof })
    await reviewExactRevision(reviewRequest(fc, { sourceKey: 'fc:review', reviewedAt: '2026-09-05T00:00:00+08:00' }),
      { store: f.store, confirmationPolicy: hasConfirmedProof })
    const payload = snapshot()
    payload.sources = [...payload.sources,
      { sourceId: 'artifact-fixture', kind: 'artifact-availability', authoritative: true, status: 'complete', coverage: 'Exact build-1 available' },
      { sourceId: 'human-fixture', kind: 'user-review', authoritative: true, status: 'complete', coverage: 'Actionable investigation accepted' }]
    payload.issues[0].investigations = [{ at: '2026-07-10T00:00:00+08:00', kind: 'reproducible-finding', owner: 'Engineering',
      sourceId: 'jira-frozen', evidence: [{ content: 'Synthetic finding', sha256: digestBytes('Synthetic finding'), sanitized: true }],
      review: { action: 'accept', at: '2026-07-11T00:00:00+08:00', sourceId: 'human-fixture' } }]
    payload.issues[0].works = [{ id: input.workId, resultRevisionId: fc.resultRevisionId,
      buildReady: { at: '2026-09-02T00:00:00+08:00', sourceId: 'artifact-fixture', target } }]
    await importCustomerCohorts(supplied(payload), { store: f.store })
    const read = await readCustomerCohorts('cohort-frozen', { store: f.store })
    expect(read.projection.quarters.Q3.issues[0].secondary).toMatchObject({ investigation: {
      state: 'measured', days: 9, eventAt: '2026-07-10T00:00:00+08:00', reviewAt: '2026-07-11T00:00:00+08:00' },
      confirmedWork: [{ state: 'measured', days: 3, workId: input.workId, resultRevisionId: fc.resultRevisionId,
        checkCompletedAt: '2026-09-03T00:00:00+08:00' }] })
    expect(read.projection.quarters.Q3.eligible).toBe(1)
    const correctedIssue = { ...payload.issues[0], key: 'BCIN-2' }
    await correctCustomerCohorts({ apiVersion: 'q4-workflow/v1', id: read.id, sourceKey: 'cohorts:other-issue',
      actor: 'fixture-steward', source: 'jira-frozen', reason: 'Explicit different issue association',
      actualAt: '2026-07-01T00:00:00+08:00', recordedAt: '2027-02-03T00:00:00+08:00',
      expectedRevision: read.headRevisionId, revisionId: read.resultRevisionId, digest: read.digest,
      changes: { issues: [correctedIssue], inventory: { ...payload.inventory, keys: ['BCIN-2'] } } }, { store: f.store })
    const other = await readCustomerCohorts(read.id, { store: f.store })
    expect(other.projection.quarters.Q3.issues[0].secondary.confirmedWork[0].state).toBe('missing')
  } finally { f.cleanup() }
})

test('missing actual events and mismatched work references remain explicit secondary gaps', async () => {
  const f = fixture()
  try {
    const payload = snapshot(); payload.issues[0].works = [{ id: 'missing-work', resultRevisionId: 'unknown',
      buildReady: { at: '2026-09-02T00:00:00+08:00', sourceId: 'jira-frozen', target: { artifact: 'other-target' } } }]
    await importCustomerCohorts(supplied(payload), { store: f.store })
    expect((await readCustomerCohorts('cohort-frozen', { store: f.store })).projection.quarters.Q3.issues[0].secondary)
      .toMatchObject({ investigation: { state: 'missing' }, confirmedWork: [{ state: 'missing', workId: 'missing-work' }] })
  } finally { f.cleanup() }
})

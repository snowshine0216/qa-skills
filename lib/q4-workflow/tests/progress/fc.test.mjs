import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, progress, recordedAt } from '../risk/fixtures.mjs'
it('a claimed reviewed behavioral result cannot qualify without its exact current FC evidence', async () => {
  const event = progress({ classification: 'behavioral-result', fcReference: {
    id: 'work-9', resultRevisionId: 'missing-revision', digest: 'a'.repeat(64) } })
  const state = await reviewedScenario(operations, { events: [event] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now: recordedAt })
    expect(result.aging.state).toBe('unknown')
    expect(result.fcEvidence[0].error).toBe('RECORD_NOT_FOUND')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
import { runFixConfirmation } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
import { hasConfirmedProof } from '../../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
import { readReviewedEvidence, reviewExactRevision } from '../../review/workflow.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { input, observation } from '../review/fixtures.mjs'
import { setup, source, concern, request, accept } from '../risk/fixtures.mjs'
it.each(['pass', 'fail', 'blocked'])('reuses exact reviewed FC %s without promoting negative evidence and guards observed drift', async status => {
  const { root, store } = setup()
  try {
    const fc = await runFixConfirmation({ ...input(), workId: 'work-9', jiraKey: 'TEST-9', sourceKey: 'fixture:fc9' },
      { store, clock: () => recordedAt, executor: async () => observation(status) })
    const saved = await store.read(fc.workId)
    const reviewed = await reviewExactRevision({ id: saved.id, expectedRevision: saved.revisionId, revisionId: saved.revisionId,
      digest: saved.digest, action: 'accept', sourceKey: 'fixture:fc-review', reviewer: 'fixture-reviewer', reviewedAt: recordedAt },
      { store, confirmationPolicy: hasConfirmedProof })
    expect(reviewed.review.state).toBe('accepted')
    const event = progress({ classification: 'behavioral-result', fcReference: {
      id: saved.id, resultRevisionId: reviewed.resultRevisionId, digest: reviewed.digest } })
    const p = await operations.recordProgress(request('progress-9', event), { store }); await accept(p, store)
    const c = await operations.recordConcern(request('concern-9', concern()), { store }); await accept(c, store)
    const result = await operations.projectRisk('concern-9', { store, now: recordedAt })
    // A blocked record acknowledges its prerequisite; it has no executed behavioral result.
    expect(result.aging.state).toBe(status === 'blocked' ? 'unknown' : 'known')
    expect(result.fcEvidence[0].verdict).toBe(status === 'pass' ? 'confirmed' : status === 'fail' ? 'failed' : 'blocked')
    expect(result.fcEvidence[0].verifiedConfirmation).toBe(status === 'pass')
    expect(result.fcEvidence[0].snapshot.effort.state).toBe('unknown')
    const defaultReader = createEvidenceReader()
    const evidenceReader = async ref => ref.content?.startsWith('sanitized fixture') ? { status: 'mismatch', sha256: '0'.repeat(64) } : defaultReader(ref)
    const drift = await operations.projectRisk('concern-9', { store, now: recordedAt, evidenceReader })
    expect(drift.aging.state).toBe('unknown')
    expect(drift.fcEvidence[0].review.state).toBe('stale')
    const historical = await readReviewedEvidence(saved.id, { store, revision: reviewed.headRevisionId, evidenceReader, confirmationPolicy: hasConfirmedProof })
    expect(historical.review.state).toBe('accepted')
    expect(historical.integrity.valid).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('a reviewed not-run FC conclusion retains its negative state without becoming behavioral progress', async () => {
  const { root, store } = setup()
  try {
    const fc = await runFixConfirmation({ ...input(), workId: 'work-9', jiraKey: 'TEST-9', sourceKey: 'fixture:not-run' },
      { store, clock: () => recordedAt, executor: async () => observation('not-run') })
    const saved = await store.read(fc.workId)
    const reviewed = await reviewExactRevision({ id: saved.id, expectedRevision: saved.revisionId, revisionId: saved.revisionId,
      digest: saved.digest, action: 'accept', sourceKey: 'fixture:not-run-review', reviewer: 'fixture-reviewer', reviewedAt: recordedAt }, { store })
    const event = progress({ classification: 'behavioral-result', fcReference: { id: saved.id, resultRevisionId: reviewed.resultRevisionId, digest: reviewed.digest } })
    const p = await operations.recordProgress(request('progress-9', event), { store }); await accept(p, store)
    const c = await operations.recordConcern(request('concern-9', concern()), { store }); await accept(c, store)
    const result = await operations.projectRisk('concern-9', { store, now: recordedAt })
    expect(result.aging.state).toBe('unknown')
    expect(result.fcEvidence[0].verdict).toBe('inconclusive')
    expect(result.fcEvidence[0].review.state).toBe('accepted')
    expect(result.fcEvidence[0].verifiedConfirmation).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

import { expect, test } from 'vitest'
import { recordReadiness, readReadiness, reviewReadiness, correctReadiness } from '../../../readiness/workflow/api.mjs'
import { request, setup, instant, verifiedRegister } from './fixtures/register.mjs'

export const exactReview = detail => ({ apiVersion: 'q4-workflow/v1', id: detail.id, expectedRevision: detail.headRevisionId,
  revisionId: detail.resultRevisionId, digest: detail.digest, reviewer: 'fixture-reviewer', action: 'accept',
  sourceKey: 'fixture:exact-review', reviewedAt: instant })
test('exact review and correction preserve old snapshots and mark affected current acceptance stale', async () => {
  const deps = setup()
  try {
    const first = await recordReadiness(request(verifiedRegister()), deps)
    const accepted = await reviewReadiness(exactReview(first), deps)
    expect(accepted.review.state).toBe('accepted')
    const gates = structuredClone(first.snapshot.gates); gates[0].status = 'blocked'; gates[0].gaps = ['Access lost']
    const corrected = await correctReadiness({ ...exactReview(accepted), actor: 'fixture-steward', source: 'register',
      actualAt: instant, recordedAt: instant, reason: 'Sourced access correction', sourceKey: 'fixture:correction', changes: { gates } }, deps)
    expect(corrected).toMatchObject({ exitCode: 0, review: { state: 'pending' }, readiness: { prospectiveFC: { state: 'blocked' } } })
    expect(corrected.reviewHistory[0].staleForCurrent).toBe(true)
    expect((await readReadiness({ id: accepted.id, revision: accepted.headRevisionId }, deps)).review.state).toBe('accepted')
    expect(await reviewReadiness({ ...exactReview(first), sourceKey: 'fixture:stale-review' }, deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})

test('source metadata drift stales exact acceptance and cannot silently re-review or authorize start', async () => {
  const deps = setup()
  try {
    const detail = await recordReadiness(request(verifiedRegister()), deps)
    const accepted = await reviewReadiness(exactReview(detail), deps)
    const currentSources = accepted.snapshot.sources.map(source => ({ ...source, version: 'changed-source' }))
    expect(await readReadiness({ id: detail.id, currentSources }, deps)).toMatchObject({ review: { state: 'stale' }, readiness: { prospectiveFC: { state: 'blocked' } } })
    expect(await reviewReadiness({ ...exactReview(accepted), currentSources, sourceKey: 'drifted-review' }, deps)).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  } finally { deps.cleanup() }
})

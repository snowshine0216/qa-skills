import { expect, test } from 'vitest'
import * as boundary from '../../checkins/workflow.mjs'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { setup, request } from './fixtures.mjs'

test('partial answers survive a freshly constructed store/continue boundary; stale expected revision requires reread', async () => {
  const fixture = await setup(), first = await boundary.runCheckin(request(fixture.concern, {
    interrupted: true, answers: [{ key: 'impact', state: 'unknown', reason: 'No independent customer impact source' }] }), fixture)
  expect(first.snapshot.lifecycle).toBe('interrupted')
  const fresh = { ...fixture, store: createEvidenceStore({ fixtureRoot: fixture.root }) }
  const next = request(fixture.concern, { sourceKey: 'checkin:continue', expectedRevision: first.revisionId,
    resume: { revisionId: first.revisionId, digest: first.snapshotDigest }, answers: [{ key: 'decision', state: 'not-applicable', reason: 'No decision in supplied scope' }] })
  const continued = await boundary.continueCheckin(next, fresh)
  expect(continued.exitCode).toBe(0)
  expect(continued.snapshot.answers.impact.state).toBe('unknown')
  expect(continued.snapshot.answers.decision.state).toBe('not-applicable')
  expect(continued.snapshot.batch.questions.map(question => question.key)).toEqual(['ownerAction', 'commitment'])
  const stale = await boundary.continueCheckin({ ...next, sourceKey: 'checkin:stale' }, fresh)
  expect(stale).toMatchObject({ exitCode: 1, status: 'reconciliation-required', error: 'STALE_REVISION' })
})

test('same exact source request replays without a new standalone prompt, while changed payload conflicts', async () => {
  const fixture = await setup(), input = request(fixture.concern)
  const first = await boundary.runCheckin(input, fixture)
  const replay = await boundary.runCheckin(input, fixture)
  expect(replay.exitCode).toBe(0)
  expect(replay.revisionId).toBe(first.revisionId)
  expect(replay.save.replay).toBe(true)
  expect(replay.newStandalone).toBe(false)
  const changed = await boundary.runCheckin({ ...input, answers: [{ key: 'decision', state: 'unknown', reason: 'Changed content' }] }, fixture)
  expect(changed).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
})

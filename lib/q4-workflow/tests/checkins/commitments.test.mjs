import { expect, test } from 'vitest'
import { runCheckin } from '../../checkins/workflow.mjs'
import { at, setup, request } from './fixtures.mjs'

const promise = deadline => ({ key: 'commitment', state: 'known', value: { id: 'update-9', owner: 'operator', action: 'Provide next update',
  deadline, timezone: 'Asia/Shanghai', actualAt: '2026-10-15T17:00:00+08:00', source: 'synthetic-human-commitment', provenance: 'manual-log', evidenced: true } })

test('evidenced overdue commitment gets one reminder only in an eligible explicitly invoked daily checkin and then remains in digest follow-up', async () => {
  const fixture = await setup(), input = request(fixture.concern, { triggers: ['weekly', 'event'], answers: [promise('2026-10-16T09:30:00+08:00')] })
  const first = await runCheckin(input, fixture)
  expect(first.snapshot.followUp.newReminder).toBe(false)
  const daily = await runCheckin({ ...input, sourceKey: 'checkin:daily', expectedRevision: first.revisionId, triggers: ['daily'], answers: [] }, fixture)
  expect(daily.snapshot.followUp).toMatchObject({ overdue: true, newReminder: true, unresolved: true })
  const later = await runCheckin({ ...input, sourceKey: 'checkin:later', expectedRevision: daily.revisionId, triggers: ['daily', 'weekly'], answers: [] }, fixture)
  expect(later.snapshot.followUp).toMatchObject({ overdue: true, newReminder: false, unresolved: true })
  expect(later.snapshot.reminders).toHaveLength(1)
})

test('defer records only supplied reason/revisit and preserves original commitment, deadline and substantive age', async () => {
  const fixture = await setup(), first = await runCheckin(request(fixture.concern, { answers: [promise('2026-10-16T09:30:00+08:00')] }), fixture)
  const deferred = await runCheckin(request(fixture.concern, { sourceKey: 'checkin:defer', expectedRevision: first.revisionId,
    answers: [{ key: 'commitment', state: 'defer' }] }), fixture)
  expect(deferred.snapshot.commitment).toEqual(first.snapshot.commitment)
  expect(deferred.snapshot.commitment.value.deadline).toBe('2026-10-16T09:30:00+08:00')
  expect(deferred.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
  expect(deferred.snapshot.deferrals[0].answer).toEqual({ key: 'commitment', state: 'defer' })
  expect(deferred.snapshot.followUp.newReminder).toBe(false)
  expect(deferred.snapshot.communication.delivery).toBe('unknown')
})

test.each([
  ['exact deadline', at, true, false],
  ['before deadline', '2026-10-16T10:00:01+08:00', true, false],
  ['unevidenced deadline', '2026-10-16T09:00:00+08:00', false, false],
])('%s does not fabricate an overdue reminder', async (name, deadline, evidenced, newReminder) => {
  const fixture = await setup(), answer = promise(deadline)
  answer.value.evidenced = evidenced
  const result = await runCheckin(request(fixture.concern, { answers: [answer] }), fixture)
  expect(result.snapshot.followUp.newReminder).toBe(newReminder)
  expect(result.snapshot.commitment.value.deadline).toBe(deadline)
})

test('a sourced commitment correction creates a new material revision, preserves original lineage and does not reuse the prior reminder as a new one', async () => {
  const fixture = await setup(), original = promise('2026-10-16T09:30:00+08:00')
  const first = await runCheckin(request(fixture.concern, { answers: [original] }), fixture)
  const replacement = { ...original, state: 'correct', source: 'corrected-commitment-source', reason: 'Owner explicitly changed next update', actualAt: at,
    value: { ...original.value, deadline: '2026-10-16T10:30:00+08:00', actualAt: at, source: 'corrected-commitment-source' } }
  const corrected = await runCheckin(request(fixture.concern, { sourceKey: 'checkin:commitment-correction', expectedRevision: first.revisionId,
    answers: [replacement] }), fixture)
  expect(corrected.exitCode).toBe(0)
  expect(corrected.snapshot.batch.materialRevision).not.toBe(first.snapshot.batch.materialRevision)
  expect(corrected.snapshot.commitment.predecessor).toBe(first.snapshot.commitment.revisionId)
  expect(corrected.snapshot.commitmentHistory.map(item => item.value.deadline)).toEqual(['2026-10-16T09:30:00+08:00', '2026-10-16T10:30:00+08:00'])
  expect(corrected.snapshot.followUp).toMatchObject({ overdue: false, newReminder: false })
  expect(corrected.snapshot.reminders).toHaveLength(1)
})

test('an already reviewed source commitment is prefilled and supplies an overdue reminder without inventing its actual creation time', async () => {
  const { concern } = await import('../risk/fixtures.mjs')
  const facts = concern(at, { impact: { credible: true, kind: 'commitment-threat', description: 'Supplied release update missed',
    actualAt: '2026-10-15T17:00:00+08:00', commitment: { owner: 'operator', action: 'Provide next update', deadline: '2026-10-16T09:30:00+08:00' } } })
  const fixture = await setup(at, { facts })
  const result = await runCheckin(request(fixture.concern, { triggers: ['daily'] }), fixture)
  expect(result.snapshot.batch.questions.map(question => question.key)).not.toContain('commitment')
  expect(result.snapshot.commitment.value).toEqual(facts.impact.commitment)
  expect(result.snapshot.commitment.sourceBinding).toMatchObject({ concernRevision: fixture.concern.resultRevisionId,
    sourceId: 'fixture-source', actualCommitmentTime: { state: 'unknown' } })
  expect(result.snapshot.followUp.newReminder).toBe(true)
})

test('materially conflicting source commitment stays visible but cannot establish an evidenced overdue reminder', async () => {
  const { concern } = await import('../risk/fixtures.mjs')
  const facts = concern(at, { materialConflicts: ['Competing commitment dates not reconciled'],
    impact: { credible: true, kind: 'commitment-threat', description: 'Conflicting update date', actualAt: at,
      commitment: { owner: 'operator', action: 'Provide update', deadline: '2026-10-16T09:30:00+08:00' } } })
  const fixture = await setup(at, { facts })
  const result = await runCheckin(request(fixture.concern), fixture)
  expect(result.snapshot.followUp.newReminder).toBe(false)
  expect(result.snapshot.commitment.deadlineEvidenced).toBe(false)
  expect(result.snapshot.aging.state).toBe('unknown')
})

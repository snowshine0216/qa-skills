import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'

import { observation } from './fixtures/evidence.mjs'

it.each([
  ['pass', 'not-reproducible', 'not-reproducible'], ['pass', '', null],
  ['failed', 'fix-not-working', 'fix-not-working'], ['failed', 'regression-found', 'regression-found'],
  ['blocked', 'build-not-deployed', 'build-not-deployed'], ['blocked', 'env-down', 'env-down'],
  ['blocked', 'access-denied', 'access-denied'], ['blocked', 'data-missing', 'data-missing'],
  ['blocked', 'steps-unclear', 'steps-unclear'], ['failed', 'env-down', 'unknown'],
  ['blocked', 'new-code', 'unknown'], ['failed', '', 'unknown'],
])('C05 preserves %s / %s parser semantics', (outcome, code, expected) => {
  const input = observation(outcome)
  input.comments.entries[0].body = `AI-VERIFY: ${outcome} ${code} -- a note`
  const result = projectVerificationEvidence({ observations: [input] })
  expect(result.events[0]).toMatchObject({ outcome, code: expected, eventTime: '2026-10-27T02:00:00.000Z',
    clock: { original: '2026-10-27T10:00:00+0800' }, identity: { issueId: '42', site: 'strategyagile.atlassian.net' } })
  expect(result.events[0].note).toContain('a note')
})

it.each([
  ['2026-10-27T02:00:00Z', undefined, '2026-10-27T02:00:00.000Z'],
  ['2026-10-27T10:00:00+08:00', 'instant', '2026-10-27T02:00:00.000Z'],
  ['2026-10-27T10:00:00.12000+0800', undefined, '2026-10-27T02:00:00.120Z'],
  ['2026-02-30T00:00:00Z', undefined, null], ['2026-10-27', undefined, null],
  ['2026-10-27T10:00:00', undefined, null], ['2026-10-27T02:00:00Z', 'date', null],
  ['2026-10-27T02:00:00.0001Z', undefined, null], [null, undefined, null],
])('C06 keeps strict provider instant/precision %s / %s', (created, createdPrecision, expected) => {
  const input = observation()
  input.comments.entries[0] = { ...input.comments.entries[0], created, createdPrecision }
  const event = projectVerificationEvidence({ observations: [input] }).events[0]
  expect(event.eventTime).toBe(expected)
  expect(event.clock.original).toBe(created)
  if (expected === null) expect(event.gaps.map(gap => gap.code)).toContain('verification-event-time-missing')
})

it.each(['later-other', 'tied-reason', 'edited', 'unorderable', 'truncated', 'conflicting-labels'])('C07/C05 qualifies %s without substituting clocks', problem => {
  const input = observation()
  const first = input.comments.entries[0]
  if (problem === 'later-other') input.comments.entries.push({ id: 'c2', body: 'ai-verify: failed fix-not-working', created: '2026-10-28T02:00:00Z' })
  if (problem === 'tied-reason') input.comments.entries.push({ ...first, id: 'c2', body: 'ai-verify: pass not-reproducible' })
  if (problem === 'edited') first.updated = '2026-10-28T02:00:00Z'
  if (problem === 'unorderable') input.comments.entries.push({ id: 'c2', body: 'ai-verify: pass — later?', created: null })
  if (problem === 'truncated') input.comments.terminalReached = false
  if (problem === 'conflicting-labels') input.issue.fields.labels = ['ai-verify-failed', 'ai-verify-blocked', 'ai-fix-confirmation']
  const event = projectVerificationEvidence({ observations: [input] }).events[0]
  expect(event.eventTime).toBeNull()
  expect(event.gaps.length).toBeGreaterThan(0)
  expect(event.original).toEqual(input)
  expect(event.outcome).toBe(problem === 'conflicting-labels' ? 'failed' : 'pass')
})

it('C05 conflict detection uses distinct signals and preserves ordinary legacy/failed precedence', () => {
  for (const [labels, expected] of [
    [['ai-verify-pass', 'ai-verify-pass', 'ai-fix-confirmation'], 'pass'],
    [['ai-verify-failed', 'ai-fix-confirmation'], 'failed'],
  ]) {
    const input = observation(expected)
    input.issue.fields.labels = labels
    expect(projectVerificationEvidence({ observations: [input] }).events[0].eventTime).not.toBeNull()
  }
})

it('C07 equivalent updated instant is not an edit; future-created verification stays untimed', () => {
  const input = observation()
  input.comments.entries[0].updated = '2026-10-27T02:00:00.000Z'
  expect(projectVerificationEvidence({ observations: [input] }).events[0].eventTime).not.toBeNull()
  input.comments.entries[0].created = '2027-10-27T02:00:00.000Z'
  delete input.comments.entries[0].updated
  expect(projectVerificationEvidence({ observations: [input] }).events[0].eventTime).toBeNull()
})

it('C09/C15 preserves installed logical/physical ownership independently of projected event identity', () => {
  const input = observation('pass', { recordId: 'installed-logical-record', physicalRecordIds: ['legacy-physical-1'] })
  expect(projectVerificationEvidence({ observations: [input] }).events[0]).toMatchObject({
    recordId: 'installed-logical-record', physicalRecordIds: ['legacy-physical-1'],
  })
})

it('C07 equal-time distinct comment identities cannot pick a correction owner by array order', () => {
  const input = observation()
  input.comments.entries.push({ ...input.comments.entries[0], id: 'c2' })
  const projected = projectVerificationEvidence({ observations: [input] })
  expect(projected.events[0].eventTime).toBeNull()
  expect(projected.events[0].gaps.map(gap => gap.code)).toContain('verification-latest-tie')
})

it('C05 provider ADF comment retains compatible reason and raw body proof', () => {
  const input = observation('blocked')
  input.comments.entries[0].body = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'ai-verify: blocked env-down — unavailable' },
  ] }] }
  const projected = projectVerificationEvidence({ observations: [input] })
  expect(projected.events[0]).toMatchObject({ outcome: 'blocked', code: 'env-down', note: 'unavailable' })
  expect(projected.events[0].original.comments.entries[0].body.type).toBe('doc')
})

it.each([{}, ['comment'], 9007199254740992])('C10 malformed provider comment ID %j stays qualified without a lossy event identity', id => {
  const input = observation()
  input.comments.entries[0].id = id
  const event = projectVerificationEvidence({ observations: [input] }).events[0]
  expect(event.eventTime).toBeNull()
  expect(event.gaps.map(gap => gap.code)).toContain('verification-comment-identity-unproven')
  expect(event.eventId).not.toContain('[object Object]')
})
